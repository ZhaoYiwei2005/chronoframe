P1 now provides the multi-window synchronization layer for Milestone 1 through a single public entry point, `src/sync/index.ts`. The hub can open or recover individual timeline windows, PRESENT can consume merged input and publish authoritative snapshots, and P2/P4 can integrate a shared viewport loop.

## Changes

- Launch PRESENT, PAST, and FUTURE with stable window names, blocked-popup reporting, safe handle reuse, and `launchWindow(mode, levelId)` for individual recovery buttons.
- Calibrate desktop viewport coordinates and resolve overlapping timelines with deterministic focus ordering.
- Track physical keyboard input, merge independent sources, preserve short jump/restart presses, and release input on blur, hidden pages, peer expiry, or disposal.
- Track peers using bounds updates and heartbeats, remove stale peers, replay snapshots to late arrivals, and handle level changes and resets without relying on broadcast self-delivery.
- Export debug helpers, integration guidance, a standalone browser harness, and regression coverage for transport and lifecycle behavior.
- Provide `startViewportLoop`: PRESENT advances physics at 60 Hz with bounded catch-up, while PAST/FUTURE render the latest snapshot. Visibility and cleanup responsibilities are explicit.
- Use English documentation and PR materials, with a repeatable submission helper that consolidates the six stages and closes only stage PRs whose commits are included.

## Validation

- `node tests/run.mjs`: all 95 tests pass.
- `npm run build`: TypeScript checking and the Vite production build pass.
- No new dependencies or package-script changes.

## Integration scope

This PR combines all six P1 stages and the preceding timestamp fix and implementation plan. The shared protocol diff contains timestamp comment corrections only; protocol fields are unchanged. Engine, level, and React component implementations are unchanged.

Real Chrome popup/alignment checks, Windows validation, and a complete Level 1 playthrough remain pending. The agent environment previously rejected the Vite listener with `listen EPERM 127.0.0.1:5173`. The browser harness uses simulated snapshots, and the viewport contract still requires P2/P4 integration verification.

The runtime supports one same-origin game session with one window per mode. It does not elect a replacement authority when PRESENT closes.
