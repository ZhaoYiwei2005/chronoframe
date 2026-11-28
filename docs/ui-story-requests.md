# feat/ui-story-LJS — interface requests from Person 4

Status after rebasing onto `main` at `3643397` (P1 sync PR #8, P2 engine PR #9). P4 does not edit files owned by P1, P2 or P3, or the shared contracts; each open item goes in through its owner.

## Open items (need an answer or a change)

| # | Owner | Item |
| --- | --- | --- |
| 11 | P1, P2 | **Physics stops whenever PRESENT is "hidden" — which happens during normal play on macOS.** See below. |
| 4 | P1 | Heartbeat runs on main-thread `setInterval`, which drops to 1 Hz (sometimes 0 Hz) in hidden windows. |
| 7 | P2 | Clear time for `LevelCompleteModal`: `worldTime` when `levelCleared` turns true? Does `worldTime` reset on death? |
| 8 | ALL | When PRESENT is closed and reopened, the level restarts from `createInitialSnapshot` — confirm this is the intended behaviour. |
| 10 | ALL | `index.html`: remove the hard-coded body classes `bg-[#0a0d12] text-slate-100`; colours come from `src/index.css`. |

### 11. PRESENT physics freezes while PRESENT is hidden

`startViewportLoop` runs on `requestAnimationFrame` and skips physics while `document.hidden`. The Stage 0 probe on macOS (MacBook Air M4, Chrome 154) shows that Chrome marks PRESENT as hidden far more often than expected: when the Hub is clicked, while PAST is dragged across PRESENT, and when focus moves between game windows. In that state `requestAnimationFrame` runs at 0 Hz, so the world would stop during ordinary play.

What kept running in every state: a timer inside a Web Worker (steady 10 Hz at a 100 ms interval in all 43 measured groups).

Proposal: drive PRESENT's fixed-step physics and snapshot publishing from a Worker tick (keep the accumulator and the 5-step cap), and keep rendering on `requestAnimationFrame`. A Worker-driven heartbeat fixes item 4 the same way. Still to confirm: whether PRESENT was actually invisible on screen at those moments (if it was visible but reported hidden, PAST and FUTURE would also stop drawing while visible).

### 4. Heartbeat under throttling

`startSync` sends heartbeats from `setInterval(…, 500)` with a 3000 ms stale timeout. In hidden windows the probe measured main-thread timers at 1 Hz, with 0 Hz in some 1 s samples; Chrome's intensive throttling reduces this to once per minute after 5 minutes hidden. A hidden but open window can therefore be reported as missing. Proposal: send the heartbeat from a Worker timer.

## Resolved

| # | Item | Resolution |
| --- | --- | --- |
| 1 | Single-window launch | `launchWindow(mode, levelId, options)`; fixed names `chronoframe-*`; no `noopener`; open windows are focused, not reloaded; `activeModes` protects windows owned by another page. P4 keeps a read-only online-window registry in the Hub (subscribe to `WINDOW_BOUNDS` / `WINDOW_CLOSED`) to pass as `activeModes` after a Hub refresh. |
| 2 | Timebase | `getSyncTimestamp()` = `performance.timeOrigin + performance.now()`; `protocol.ts` comments updated. |
| 3 | Input | Keys cleared on `blur` and `visibilitychange`; input from stale peers is dropped. |
| 5 | Rendering | `renderFrame` sizes the canvas and sets the DPR transform itself; colours live in `PALETTES` (`engine/constants.ts`). P4 only sizes the canvas with CSS and must not touch `canvas.width/height` or the transform. |
| 6 | Physics | `stepPhysics(snapshot, level, input, windows, dt)` with a clamped `dt`; called by `startViewportLoop` at 1/60 s. |
| 7a | Tutorial state | `activeTutorialId` is computed inside `stepPhysics` (P2). |
| 9 | Commands | `sendLoadLevel` / `sendResetLevel` apply locally in PRESENT and broadcast. |
| — | Loop ownership | P1's `startViewportLoop` owns the loop; P4's `GameViewport` wires `startSync` + `startViewportLoop` + P2 callbacks and disposes both (loop first). |

## Stage 0 browser probe results (macOS)

MacBook Air 15" M4, macOS 26.6.2, Chrome 154, no external monitor, DPR 2. Probe pages live outside the repo (`CamHack2026/probes/`).

| Test | Result |
| --- | --- |
| One click opens 3 popups | Before allowing popups: only PRESENT opens, PAST and FUTURE blocked (2 of 2 tries). After allowing: all 3 opened in 2 of 3 tries; once PAST was still blocked. Retrying missing windows is required. |
| Hidden window rates | `requestAnimationFrame` 0 Hz; main-thread `setInterval` 1 Hz (min 0); Worker timer 10 Hz (expected 10). |
| Visible window rates | `requestAnimationFrame` median 60 Hz; timers 10 Hz. |
| `BroadcastChannel` self-delivery | The sending object never received its own message (23/23); a second object in the same window always did. |
| `performance.now()` across windows | Same instant: PAST read 1424 ms, PRESENT 398083 ms; `timeOrigin + now()` agreed within about 1 ms. |
| Named-window reuse | At most one window per mode at any time; opening from inside a popup works. Re-opening an open window by name reloads it (now avoided by `launchWindow`). |
| Window geometry | Side border 0 px; title bar + toolbar 87 px; consistent across windows. Visual alignment check still to do. |
| Channel round trip | Not measured on macOS (about 1 ms in headless Chrome). |
| Windows (OS) | Not yet tested. |

## Gameplay risks (for P2 and P3)

- **Past bridge window may be too short.** With `crumbleDelay` 0.35 s and a 2.0 s offset, the bridge disappears in PAST about 2.35 s after Echo first touches it. Crossing takes about 1.4 s, which leaves under 1 s to read the prompt and drag a real window. Suggestion: teach the player to place PAST over the pit before stepping on the bridge, or hold the world until the lens is in place.
- **Future gate can be bypassed by waiting.** The gate opens in PRESENT anyway 2 s after the lever, so the FUTURE lens only saves 2 s. It needs a time constraint, for example a laser timed to fire at the gate just as it finishes opening in PRESENT, or a lever that must be held.
