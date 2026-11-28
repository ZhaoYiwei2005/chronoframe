# P1 Milestone 1 Validation Record

## Completed Automated Validation

Run from the repository root:

```bash
node tests/run.mjs
npm run build
```

The recorded validation passed all 95 tests with no failures, skipped tests, or TODOs, along with the TypeScript + Vite build. The suite contained 91 tests through stage 5, and stage 6 added four viewport-loop tests. No npm dependencies were added, and `package.json` was unchanged. The test runner writes bundled artifacts to a system temporary directory and removes them when finished.

| Module | Coverage |
| --- | --- |
| Launching | Order, partial/all popup blocking, handle reuse, forced reload, single-window recovery, single-use `activeModes` iterators, and screen bounds |
| Coordinates/overlap | Intersection, containment, edge contact, half-open boundaries, deterministic focus ties, default PRESENT ownership, calibration, and side-docked DevTools protection |
| Keyboard | Multiple keys per action, source merging, left/right cancellation, shortcut/editor filtering, release recovery, and blur/hidden/disposal cleanup |
| Runtime | Subscription before broadcasting, initial focus state, final movement updates at 120Hz, 500ms heartbeats, expiration by local receipt time, recovery, edge latching, and source cleanup |
| Snapshots/control | Authoritative source, cache copies, new-window and idle replay, cache invalidation on level changes/resets, and local callbacks without self-loopback |
| Lifecycle | StrictMode remounts, idempotent disposal, `pagehide` ordering, listener/timer cleanup, and cleanup after initialization errors |
| Transport/public API | Real Node BroadcastChannel self-delivery exclusion, unsubscription, structured cloning, and closure; clocks with distinct time origins, imports without a DOM, and debug reads without side effects |
| Viewport loop | PRESENT-only physics and publication, render-only PAST/FUTURE behavior, first-snapshot waiting, fixed 1/60-second steps, visibility recovery without hidden-time catch-up, a five-step catch-up cap, independent sync ownership after disposal, and a required PRESENT physics callback |

## Real Chrome Test Entry Point

The standalone test page uses only P1 modules and simulated snapshots, without depending on unfinished P2/P4 code. It is not a playable Level 1.

```bash
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open the [P1 multi-window test page](http://127.0.0.1:5173/tests/browser/sync-harness.html). Use one display at 100% page zoom and keep PRESENT at least partially visible. Close test windows afterward so that the fixed channel does not interfere with an actual game session.

| Check | Procedure and Expected Result | Status |
| --- | --- | --- |
| Popups and reopening | Launch all three windows. If any are blocked, check the blocked list and use each single-window button. Existing windows must not reload. | Pending real-browser testing |
| Desktop alignment | Drag PAST/FUTURE over PRESENT. Reference grids/crosshairs should align at desktop coordinates, with a target error of about 1 CSS pixel. | Pending real-browser testing |
| Focus and input | Press arrow keys, Space, and R in each window. PRESENT's simulated state should change, and movement should stop after focus changes and key release. | Pending real-browser testing |
| Editor filtering | Type A/D/W/R in the input field. The simulated player must not respond. | Pending real-browser testing |
| Late joins and recovery | Close and reopen a lens. Online/missing status should update, and the new window should receive a snapshot within approximately one second under normal scheduling. | Pending real-browser testing |
| Unresponsive-peer recovery | Pause a lens for more than three seconds, then resume it. It must be excluded from overlap/input while unavailable and recover after new bounds arrive. | Automated coverage passed; real-browser testing pending |
| Full Level 1 | After P2/P4 integration, verify the past bridge, future door, and level completion. | Pending engine/UI integration |
| Windows | Repeat the checks in Chrome on the target Windows device. | Pending testing on a teammate's device |

The recorded real-browser blocker was `listen EPERM: operation not permitted 127.0.0.1:5173` when starting the development server. It did not prevent Node regressions or the production build, but those checks do not establish that popup behavior, browser chrome offsets, or level completion have passed.

## Known Limitations

- The fixed channel supports one same-origin game with one window per mode; authority does not migrate automatically.
- Most recent focus time approximates OS stacking order. Background timers and rAF can be throttled.
- Horizontal DevTools clamping prevents large offsets, but bottom-docked DevTools still affect title-bar estimates. Use a separate DevTools window or manual calibration.
- Read `getInput()` once per physics step. Use `getDebugState()` for debugging without consuming pending edges.
