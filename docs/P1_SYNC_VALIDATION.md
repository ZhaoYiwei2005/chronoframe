# P1 Milestone 1 Validation Record

## Completed Automated Validation

Run from the repository root:

```bash
node tests/run.mjs
npm run build
node tests/build-harness.mjs
```

The latest 2026-11-28 follow-up passed all 140 tests with no failures, skipped tests, or TODOs, along with the TypeScript + Vite build. The earlier review passed 105 tests; worker and launcher changes brought that to 138, and rebasing onto `main` at `e56a42a` added two real P1/P2 integration tests. No npm dependencies were added, and `package.json` and the upstream lockfile were unchanged. The test runner bundles ES modules to preserve `import.meta.url` and removes its temporary output afterward.

`node tests/build-harness.mjs` separately builds the real sync consumer and verifies that its JavaScript references an emitted heartbeat worker containing the BroadcastChannel transport. This passes and removes its temporary output. It matters because the placeholder production app does not yet import sync, so its normal build alone does not exercise worker asset bundling.

| Module | Coverage |
| --- | --- |
| Launching | Omitted/empty level IDs, order, popup blocking, handle reuse, refreshed-launcher/expired-registry named-window recovery, pending blank navigation protection, inaccessible targets, failed initialization retries, closed handles overriding stale `activeModes`, explicit forced reload, and screen bounds |
| Coordinates/overlap | Intersection, containment, edge contact, half-open boundaries, deterministic focus ties, default PRESENT ownership, calibration, and side-docked DevTools protection |
| Keyboard | Multiple keys per action, source merging, left/right cancellation, shortcut/editor filtering, release recovery, and blur/hidden/disposal cleanup |
| Runtime | Fresh render-time geometry without extra broadcasts, disposed bounds reads, configured heartbeat intervals with jitter tolerance, subscription before broadcasting, initial focus state, final movement updates at 120Hz, 500ms heartbeats, expiration by local receipt time, recovery, edge latching, and source cleanup |
| Worker/recovery | Direct broadcasts without main-thread acknowledgement, one queued tick, ordered geometry/input/closure, silent release before worker termination, startup/async failure cleanup without a window timer fallback, bounded resume grace, and expiry despite repeated slow callbacks |
| Snapshots/control | Authoritative source, cache copies, new-window and idle replay, cache invalidation on level changes/resets, and local callbacks without self-loopback |
| Lifecycle | StrictMode remounts, idempotent disposal, `pagehide` ordering, listener/timer cleanup, and cleanup after initialization errors |
| Transport/public API | Real Node BroadcastChannel self-delivery exclusion, unsubscription, structured cloning, and closure; clocks with distinct time origins, imports without a DOM, and debug reads without side effects |
| Viewport loop | No redundant publications at 120Hz, initially paused cache seeding and late-window replay, PRESENT-only physics and publication, render-only PAST/FUTURE behavior, first-snapshot waiting, fixed 1/60-second steps, visibility recovery without hidden-time catch-up, a five-step catch-up cap, independent sync ownership after disposal, and a required PRESENT physics callback |
| Rebased engine integration | Real `createInitialSnapshot` / `createPhysicsState` / `stepPhysics` through the sync loop: fixed-step movement and immutable snapshot publication at 120Hz rendering; raw held restart resets once until release/repress |

## Real Chrome Test Entry Point

The standalone test page uses only P1 modules and simulated snapshots, without depending on unfinished P2/P4 code. It is not a playable Level 1.

```bash
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open the [P1 multi-window test page](http://127.0.0.1:5173/tests/browser/sync-harness.html). Use one display at 100% page zoom and keep PRESENT at least partially visible. Close test windows afterward so that the fixed channel does not interfere with an actual game session.

| Check | Procedure and Expected Result | Status |
| --- | --- | --- |
| Popups and reopening | Launch all three windows. If any are blocked, check the blocked list and use each single-window button. Existing windows must not reload. | Partial Chrome pass: blocking/retry, PRESENT reuse after Hub refresh, and closed PAST reopening passed. FUTURE remains pending; empty-registry lookup is unit-tested only. |
| Desktop alignment | Drag PAST/FUTURE over PRESENT. Reference grids/crosshairs should align at desktop coordinates, with a target error of about 1 CSS pixel. | Pending real-browser testing |
| Focus and input | Press arrow keys, Space, and R in each window. PRESENT's simulated state should change, and movement should stop after focus changes and key release. | Partial Chrome pass: PAST forwarded Right/Space; PRESENT applied one jump. Held-key focus/release, R, and FUTURE remain pending. |
| Editor filtering | Type A/D/W/R in the input field. The simulated player must not respond. | Passed in Chrome PAST: typing adwr left accepted/forwarded gameplay counts unchanged. |
| Late joins and recovery | Close and reopen a lens. Online/missing status should update, and the new window should receive a snapshot within approximately one second under normal scheduling. | Partial Chrome pass: reopened PAST received the existing state without publishing; closure updated membership. One-second timing remains unmeasured. |
| Unresponsive-peer recovery | Pause a lens for more than three seconds, then resume it. It must be excluded from overlap/input while unavailable and recover after new bounds arrive. | Automated coverage passed; real-browser testing pending |
| Full Level 1 | After P2/P4 integration, verify the past bridge, future door, and level completion. | Pending engine/UI integration |
| Windows | Repeat the checks in Chrome on the target Windows device. | Pending testing on a teammate's device |

The earlier server-start blocker (`listen EPERM: operation not permitted 127.0.0.1:5173`) did not recur in the 2026-11-28 review follow-up: Vite started successfully at the address above. A running server and passing Node/build checks alone do not establish popup behavior, browser chrome offsets, or level completion; browser evidence is recorded separately below.

### Chrome Observations Before Worker Migration, 2026-11-28

Native Chrome on macOS opened the harness in a fresh window. Launch-all opened PRESENT and correctly reported PAST/FUTURE as blocked. Clicking PRESENT's individual Open PAST button opened a separate lens. PAST reported both modes online, 26 received snapshots, zero published snapshots, and simulation time 7.28. This verifies a real popup retry and cross-window snapshot delivery, without establishing exact join latency or desktop pixel alignment.

PAST accepted and forwarded two gameplay edges (Right and Space). Space changed the replicated marker from `(160, 240)` to `(160, 190)`, and PRESENT reported one jump and zero resets. Typing `adwr` in PAST's editable input left both accepted and forwarded counts at two. Closing PAST made PRESENT report only itself online. The Hub's Open PRESENT button reused the running window: the marker and jump count remained unchanged while world time advanced to 13.32. Closing PRESENT made the Hub report no online modes.

All three test windows (Hub, PRESENT, and PAST) were closed afterward, and the temporary Vite server was stopped. FUTURE was never opened. These observations predate the Worker migration; see the follow-up below for reopening evidence.

### Worker and Launcher Follow-up, 2026-11-28

A fresh native Chrome run on the worker/launcher implementation before the rebase launched PRESENT and PAST. Space in PAST changed the shared marker from `(160, 240)` to `(160, 190)`. Both peers remained online across multiple UI interactions lasting more than three seconds; this is ordinary short background observation, not a freeze or intensive-throttling test. The rebase preserved that sync implementation; automated checks and both builds were rerun afterward.

After closing PAST, the Hub showed only PRESENT online. Reloading the Hub reset its received-snapshot counter from 1478 to 1 while preserving the shared marker and simulation time 23.23. Open PRESENT returned an already-active result without resetting state. The refreshed Hub had already received PRESENT's heartbeat, so this browser check used recovered `activeModes`; the empty-registry named-window path is covered by unit tests, not this UI run.

Open PAST then recreated the closed lens, which showed one received snapshot, zero publications, both peers online, and the existing marker/time. After closing that lens, PRESENT still reported one jump, zero resets, and advancing world time 29.10. Closing PRESENT left the Hub with no online peers. All test windows and the temporary server were closed afterward.

Still unverified: long-duration background throttling, page/worker freeze, energy-saver behavior, precise recovery latency, desktop pixel alignment, held-key focus/release in all modes, FUTURE, full Level 1, and Windows. A paused main-thread delivery and a continuously slow main thread are covered deterministically in the automated suite.

## Known Limitations

- The fixed channel supports one same-origin game with one window per mode; authority does not migrate automatically.
- Most recent focus time approximates OS stacking order. Background timers and rAF can be throttled.
- Worker heartbeats replay the latest supplied geometry; they do not prove the main thread is progressing. Workers can still freeze with their owner page. Unit tests simulate blocked main delivery and worker scheduling; they do not replace long-duration browser energy-saver/freeze testing.
- Horizontal DevTools clamping prevents large offsets, but bottom-docked DevTools still affect title-bar estimates. Use a separate DevTools window or manual calibration.
- Read `getInput()` once per physics step. Use `getDebugState()` for debugging without consuming pending edges.
