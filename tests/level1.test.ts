import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createInitialSnapshot, createPhysicsState, stepPhysics } from '../src/engine';
import { level1 } from '../src/levels/level1';
import { type InputState, type WindowBounds } from '../src/shared/protocol';
import { type TimelineMode } from '../src/shared/types';
import { EMPTY_INPUT } from '../src/sync/input';
import { FIXED_STEP_SECONDS } from '../src/sync/viewportLoop';

const ANCHOR = { x: 200, y: 120 };

function makeWindow(
  mode: TimelineMode,
  wx: number,
  wy: number,
  w: number,
  h: number,
  focusedAt: number
): WindowBounds {
  return {
    mode,
    viewportX: ANCHOR.x + wx,
    viewportY: ANCHOR.y + wy,
    width: w,
    height: h,
    focusedAt,
    aliveAt: focusedAt,
  };
}

describe('Level 1: Broken Bridge causality', () => {
  test('covering the whole bridge with PAST still breaks in 0.3s and kills Echo', () => {
    for (const tryJump of [false, true]) {
      const state = createPhysicsState();
      let snap = createInitialSnapshot(level1, ANCHOR);
      const windows: Partial<Record<TimelineMode, WindowBounds>> = {
        present: makeWindow('present', 0, 0, 720, 480, 100),
        // Whole bridge covered by PAST (-2.0s)
        past: makeWindow('past', 120, 120, 340, 340, 200),
      };

      let died = false;
      for (let tick = 0; tick < 240; tick++) {
        const input: InputState = {
          ...EMPTY_INPUT,
          right: true,
          jump: tryJump && snap.echo.x >= 120 && snap.echo.x <= 152,
        };
        snap = stepPhysics(snap, level1, input, windows, FIXED_STEP_SECONDS, state);
        if (snap.echo.dead) {
          died = true;
          break;
        }
      }

      assert.equal(died, true, `Echo must die when PAST covers whole bridge (tryJump=${tryJump})`);
      assert.ok(snap.echo.x < 405, 'Echo must not reach middle ledge when whole bridge is in PAST');
    }
  });

  test('jumping from left ledge straight into PAST right half without touching PRESENT also kills Echo', () => {
    const state = createPhysicsState();
    let snap = createInitialSnapshot(level1, ANCHOR);
    const windows: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      past: makeWindow('past', 200, 120, 340, 340, 200),
    };

    let died = false;
    for (let tick = 0; tick < 240; tick++) {
      // Jump early from x=118 (before touching bridge at x=150) straight onto PAST at x>=200
      const input: InputState = {
        ...EMPTY_INPUT,
        right: true,
        jump: snap.echo.x >= 115 && snap.echo.x <= 122 && snap.echo.grounded,
      };
      snap = stepPhysics(snap, level1, input, windows, FIXED_STEP_SECONDS, state);
      if (snap.echo.dead) {
        died = true;
        break;
      }
    }

    assert.equal(died, true, 'Must step on bridge in PRESENT before entering PAST');
  });

  test('covering right part of bridge with PAST lets Echo step in PRESENT and jump into PAST to cross', () => {
    const state = createPhysicsState();
    let snap = createInitialSnapshot(level1, ANCHOR);
    const windows: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      // Left 55px of bridge (150..205) stays in PRESENT; right 200px (205..405) is in PAST
      past: makeWindow('past', 205, 120, 340, 340, 200),
    };

    let crossed = false;
    for (let tick = 0; tick < 260; tick++) {
      const touched = snap.eventLog.find((e) => e.type === 'BRIDGE_TOUCHED');
      const input: InputState = {
        ...EMPTY_INPUT,
        right: true,
        // Step onto bridge in PRESENT first, then jump into PAST window
        jump: Boolean(touched) && snap.echo.x >= 152 && snap.echo.grounded,
      };
      snap = stepPhysics(snap, level1, input, windows, FIXED_STEP_SECONDS, state);
      assert.equal(snap.echo.dead, false, `Echo should survive at t=${snap.worldTime.toFixed(2)}`);
      if (snap.echo.x >= 405 && snap.echo.grounded) {
        crossed = true;
        break;
      }
    }

    assert.equal(crossed, true, 'Echo should cleanly cross onto middle-ledge via PRESENT -> PAST');
  });
});
