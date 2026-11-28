# feat/ui-story-LJS — interface requests from Person 4

Person 4 (UI shell, `GameViewport`, overlays, intro video) needs the answers and changes below before runtime integration (Stage 2). P4 does not edit files owned by P1, P2 or P3, or the shared contracts; each change goes in through its owner.

## Proposed ownership

| Responsibility | Owner | Where |
| --- | --- | --- |
| Open windows, named-window reuse, popup-block detection | P1 | `sync/windowManager.ts` |
| Poll and broadcast window bounds | P1 | `sync/channel.ts` |
| Send heartbeat; track window liveness | P1 | `sync/channel.ts` (P4 displays it) |
| Capture, forward and clear keyboard input | P1 | `sync/channel.ts` |
| Game loop orchestration: fixed step, snapshot broadcast, command dispatch, suspension | P4 | `components/GameViewport.tsx` (+ `components/gameRuntime.ts`) |
| `stepPhysics`, `renderFrame`, timeline evaluation | P2 | `engine/` |
| Set `activeTutorialId` and `levelCleared` | P2 or P3 (open) | — |
| Level and tutorial data | P3 | `levels/` |
| Hub, popup banner, overlays, modals, intro video | P4 | `components/`, `public/media/` |

## Questions and requests

1. **[P1] Single-window launch.** Please export `launchWindow(mode, levelId)` and use fixed window names (`chronoframe-past`, `chronoframe-present`, `chronoframe-future`) so `window.open` reuses a window that is already open. `launchAllWindows` should open only missing windows. Please do not pass `noopener`: it makes `window.open` return `null`, which looks like a blocked popup.
   - Answer:
2. **[ALL, P1] Timebase.** `performance.now()` starts at zero in each window, so raw values from different windows cannot be compared. Proposal: `focusedAt` uses `performance.timeOrigin + performance.now()`; liveness is judged by the receiver's own clock when a message arrives, not by comparing `aliveAt`. Field types stay the same; only the comment in `protocol.ts` changes.
   - Answer:
3. **[P1] Input.** Forward the full `InputState`, and send an all-false state on `blur` and `pagehide` so no key stays pressed. PRESENT also drops the input of any window marked stale or closed.
   - Answer:
4. **[P1] Heartbeat.** Send it from `setInterval`, not `requestAnimationFrame` (which stops in hidden windows). Proposed thresholds: stale after 1.5 s without a message; closed on `WINDOW_CLOSED` or after 5 s.
   - Answer:
5. **[P2] Rendering contract.** `renderFrame` draws in CSS pixels, assumes P4 has already set the `devicePixelRatio` transform, uses `save`/`restore`, never resets the transform, and keeps the three timeline colours in one exported constant.
   - Answer:
6. **[P2] Physics contract.** `stepPhysics` is pure for a given `dt` and reads no clock. The P4 loop calls it with `dt = 1/60` as many times as each frame needs (at most 5; longer gaps are dropped).
   - Answer:
7. **[P2, P3] Tutorial and clear state.** Who sets `activeTutorialId` and `levelCleared`? Is the clear time `worldTime` when `levelCleared` turns true, and does `worldTime` reset on death?
   - Answer:
8. **[ALL] PRESENT closed.** The protocol has no message to request the current snapshot. Proposal (no contract change): if PRESENT closes, the level restarts when PRESENT is reopened from the Hub. Alternative: add a `REQUEST_SNAPSHOT` message (contract change).
   - Answer:
9. **[ALL] Commands.** `BroadcastChannel` never delivers a message to the object that sent it. PRESENT will therefore apply `LOAD_LEVEL` / `RESET_LEVEL` locally and then broadcast them; the Hub sends them normally. Please confirm nobody relies on PRESENT receiving its own broadcasts.
   - Answer:
10. **[ALL] `index.html`.** Remove the hard-coded body classes `bg-[#0a0d12] text-slate-100`; colours come from the tokens in `src/index.css`.
   - Answer:

## Gameplay risks (for P2 and P3)

- **Past bridge window may be too short.** With `crumbleDelay` 0.35 s and a 2.0 s offset, the bridge disappears in PAST about 2.35 s after Echo first touches it. Crossing takes about 1.4 s, which leaves under 1 s to read the step 2 prompt and drag a real window. Suggestion: teach the player to place PAST over the pit before stepping on the bridge, or hold the world until the lens is in place. Playtest with first-time players.
- **Future gate can be bypassed by waiting.** The gate opens in PRESENT anyway 2 s after the lever, so the FUTURE lens only saves 2 s. It needs a time constraint, for example a laser timed to fire at the gate just as it finishes opening in PRESENT, or a lever that must be held.

## Browser feasibility results

Stage 0 probes (outside the repo) measure popup blocking, frame and timer rates in hidden or covered windows, channel latency, window alignment and DPR changes. Results will be added here.
