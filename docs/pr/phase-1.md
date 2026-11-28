# Phase 1: Window launching and recovery

Historical phase record. The delivery target is one consolidated PR from `feat/xiawuuu-sync` to `main` covering all six phases.

Implemented the P1 window launcher for Milestone 1. Windows open synchronously in PRESENT → PAST → FUTURE order, with opened and blocked modes reported separately. Repeated launches reuse existing windows to preserve an active game.

- Added `buildWindowUrl()` and `launchWindow()`, preserving the current origin and pathname, encoding level parameters, and using stable window names.
- Skip navigation when a retained handle or `activeModes` identifies an online window. Support explicit `forceReload` and reopening a closed window.
- Keep the initial layout within the available screen and reduce requested dimensions on small screens.
- Added a test runner and launcher regression tests without additional dependencies.

Validation at this phase: `node tests/run.mjs windowManager` passed all 14 tests; `npm run build` passed.

The phase 1 snapshot was based on `main` and also included the earlier shared-clock fix `c52bf69`, implementation plan `85cd705`, and updated execution specification. The launcher commit is `6b18498`. The clock fix updates the synchronization clock and protocol comments without changing protocol fields. Real popup behavior and complete Level 1 integration still require P2/P4 integration and browser acceptance testing.
