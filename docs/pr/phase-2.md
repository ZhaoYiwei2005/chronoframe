# Phase 2: Desktop coordinates and timeline ownership

Historical phase record. The delivery target is one consolidated PR from `feat/xiawuuu-sync` to `main` covering all six phases.

Implemented the P1 desktop-coordinate and timeline-ownership logic for Milestone 1. At an overlapping point, the most recently focused covering window wins. Equal focus timestamps use the fixed FUTURE → PAST → PRESENT priority, independent of object key order.

- Added `isPointInWindow()` with inclusive left/top and exclusive right/bottom boundaries. Uncovered points default to PRESENT.
- Preserve `null` for intersections with no area.
- Estimate the horizontal browser border only when the outer/inner width difference is within 0–32px, avoiding large offsets caused by side-docked DevTools.
- Added a centralized viewport calibration API that rejects non-finite offsets and protects internal calibration state from caller mutation.

Validation at this phase: `node tests/run.mjs overlap viewport windowManager` passed all 32 tests; `npm run build` passed.

The historical snapshot was based on `feat/xiawuuu-sync-stage-1` and added commit `b7fb7d5`. Focus initialization and stale-window removal were implemented in the subsequent runtime phase. Bottom-docked DevTools still affect the title-bar estimate; physical alignment checks should use detached DevTools or calibration.
