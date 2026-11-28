# Phase 4: Peer tracking and authoritative snapshots

Historical phase record. The delivery target is one consolidated PR from `feat/xiawuuu-sync` to `main` covering all six phases.

Implemented the P1 synchronization runtime for Milestone 1. PRESENT receives input from all windows and publishes authoritative snapshots. Bounds broadcasts, heartbeats, and peer cleanup run independently of the game physics loop.

- Added the agreed `startSync()` / `SyncHandle` API with injectable `SyncTransport`; subscribe before announcing the local bounds.
- Throttle position changes to 16ms and compare against the last bounds actually sent, preserving the final position after dragging stops. An independent heartbeat refreshes liveness.
- Expire peers using local receipt time and clear their held input and pending edges. A new bounds message restores the peer.
- Cache snapshots in PRESENT, replay them when a new peer joins, and periodically resend them while idle. Local level-load/reset callbacks run directly without depending on broadcast self-delivery.
- Latch brief jump/restart actions per source; debug reads do not consume edges. `dispose()` is idempotent and sends no close message. A real `pagehide` clears input, announces closure, and disposes the runtime.

Validation at this phase: `node tests/run.mjs runtime` passed all 31 tests; the cumulative count was 80; `npm run build` passed.

The historical snapshot was based on `feat/xiawuuu-sync-stage-3` and added commit `eada385`. This phase did not modify the shared protocol, engine, levels, or React components. The runtime supports one same-origin game session with one window per mode. Complete Level 1 and Windows browser integration remain unverified.
