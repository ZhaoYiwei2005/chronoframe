# Phase 6: Fixed-step GameViewport integration

Historical phase record. The delivery target is one consolidated PR from `feat/xiawuuu-sync` to `main` covering all six phases.

Added a GameViewport loop adapter for P2/P4 so physics, snapshot publication, and rendering have a shared integration contract. The existing `launchWindow(mode, levelId)` already supports buttons that open one window at a time.

- PRESENT runs fixed 60Hz physics and consumes input once per step. Each visible frame publishes the current snapshot after its physics substeps.
- PAST/FUTURE render only the latest snapshot. The adapter defines first-snapshot waiting, pausing, background recovery, and cleanup responsibilities.
- Catch up by at most five steps after a long frame; discard elapsed time spent hidden.
- This phase changed only `src/sync`, tests, and documentation, leaving P2/P4 files unchanged.

Validation at this phase: all 95 tests passed and `npm run build` passed. Real Chrome and complete level integration remain pending.

The historical snapshot was based on `feat/xiawuuu-sync-stage-5`; its head is `feat/xiawuuu-sync-stage-6` at commit `00fc0d3`.
