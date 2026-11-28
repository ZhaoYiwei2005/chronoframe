# Phase 3: Keyboard tracking and input merging

Historical phase record. The delivery target is one consolidated PR from `feat/xiawuuu-sync` to `main` covering all six phases.

Implemented the P1 keyboard tracker and input merging for Milestone 1. Game keys are tracked by physical code. Releasing one of several keys bound to the same action preserves the remaining key's input. Simultaneous left and right inputs cancel after merging sources.

- Added pure `codesToInputState()`, `mergeInputStates()`, and `isInputStateEqual()` helpers, plus read-only `EMPTY_INPUT`.
- Added `createKeyboardTracker()`, reporting only action-state changes and filtering repeated keydown events, IME composition, editable targets, and Ctrl/Meta/Alt shortcuts.
- Release keys on blur, page hiding, explicit clearing, or disposal. Keyup events also release previously tracked keys when the target has become editable or modifiers are held, preventing stuck input.
- Disposal is idempotent and removes all listeners. State getters return copies to protect internal state.

Validation at this phase: `node tests/run.mjs input` passed all 17 tests. Together with the 32 tests from phases 1–2, the cumulative count was 49; `npm run build` passed.

The historical snapshot was based on `feat/xiawuuu-sync-stage-2` and added commit `16a2b6b`. Cross-window forwarding and pending jump/restart edge latches were integrated into the runtime in phase 4. This phase did not modify the shared protocol or other contributors' directories.
