import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  createInitialSnapshot,
  createPhysicsState,
  evaluateWorld,
  stepPhysics,
} from '../src/engine';
import { LEVELS, getLevelById } from '../src/levels';
import { level2 } from '../src/levels/level2';
import { type InputState, type WindowBounds } from '../src/shared/protocol';
import { getTimelineOffset, type TimelineMode } from '../src/shared/types';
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

function presentOnlyWindows(): Partial<Record<TimelineMode, WindowBounds>> {
  return {
    present: makeWindow('present', 0, 0, 720, 480, 100),
    past: makeWindow('past', -360, 0, 260, 260, 50),
    future: makeWindow('future', 740, 0, 340, 380, 40),
  };
}

describe('Level 2: Missed Ride', () => {
  test('registers level-2 with per-level window offsets and sizes', () => {
    assert.ok(LEVELS.some((l) => l.id === 'level-2'));
    assert.equal(getLevelById('level-2').id, 'level-2');
    assert.equal(getTimelineOffset(level2, 'past'), -3.0);
    assert.equal(getTimelineOffset(level2, 'present'), 0.0);
    assert.equal(getTimelineOffset(level2, 'future'), 2.0);
    assert.equal(level2.windows?.past?.width, 260);
    assert.equal(level2.windows?.past?.height, 260);
  });

  test('one-way mover departs immediately in PRESENT, stays docked until 3.0s in PAST, and docks at x2', () => {
    const presentStart = evaluateWorld(level2, 0, []);
    assert.equal(presentStart.movingPlatforms[0].state, 'docked');
    assert.equal(presentStart.movingPlatforms[0].x, 125);

    const presentDeparted = evaluateWorld(level2, 2.0, []);
    assert.equal(presentDeparted.movingPlatforms[0].state, 'moving');
    assert.ok(Math.abs(presentDeparted.movingPlatforms[0].x - (125 + 80 * 2.0)) < 1e-6);

    // At worldTime=1.5s, PAST (-3.0s) evaluates localT = -1.5s -> still docked at 125 for 1.5s more
    const pastAt1500 = evaluateWorld(level2, 1.5 + getTimelineOffset(level2, 'past'), []);
    assert.equal(pastAt1500.movingPlatforms[0].state, 'docked');
    assert.equal(pastAt1500.movingPlatforms[0].x, 125);
    assert.ok(Math.abs((pastAt1500.movingPlatforms[0].timeUntilDepart ?? 0) - 1.5) < 1e-6);

    // At worldTime=9.0s, PAST (-3.0s) evaluates localT = 6.0s -> arrived and parked at x2=545
    const pastArrived = evaluateWorld(level2, 9.0 + getTimelineOffset(level2, 'past'), []);
    assert.equal(pastArrived.movingPlatforms[0].state, 'arrived');
    assert.equal(pastArrived.movingPlatforms[0].x, 545);
  });

  test('cannot catch the ride in PRESENT even when sprinting/jumping from frame 0, or skip dragging PAST', () => {
    const state = createPhysicsState();
    let snap = createInitialSnapshot(level2, ANCHOR);
    const windows = presentOnlyWindows();
    const rightInput: InputState = { ...EMPTY_INPUT, right: true };

    // Sprint and jump at every possible timing from frame 0 without PAST
    for (let jumpTick = 30; jumpTick <= 70; jumpTick++) {
      const s = createPhysicsState();
      let runSnap = createInitialSnapshot(level2, ANCHOR);
      let died = false;
      for (let i = 0; i < 180; i++) {
        const input: InputState =
          i === jumpTick ? { ...rightInput, jump: true } : rightInput;
        runSnap = stepPhysics(runSnap, level2, input, windows, FIXED_STEP_SECONDS, s);
        if (runSnap.echo.dead) {
          died = true;
          break;
        }
      }
      assert.equal(died, true, `Echo must not catch PRESENT ride when jumping at tick ${jumpTick}`);
    }

    // Reset and board in PAST, then leave stationary 260px PAST behind at x=120..380
    snap = createInitialSnapshot(level2, ANCHOR);
    const leftFixedPast: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      past: makeWindow('past', 120, 210, 260, 260, 200),
    };
    let rodeOnce = false;
    let fellWhenPastLeftBehind = false;
    for (let i = 0; i < 600; i++) {
      let input: InputState = EMPTY_INPUT;
      if (snap.echo.x < 140) {
        input =
          snap.echo.x > 88 && snap.echo.grounded
            ? { ...rightInput, jump: true }
            : rightInput;
      }
      snap = stepPhysics(snap, level2, input, leftFixedPast, FIXED_STEP_SECONDS, createPhysicsState());
      if (snap.activeTutorialId === 'l2-tut-3') rodeOnce = true;
      if (snap.echo.dead) {
        fellWhenPastLeftBehind = true;
        break;
      }
    }
    assert.equal(rodeOnce, true, 'Echo should board the ride inside PAST');
    assert.equal(
      fellWhenPastLeftBehind,
      true,
      'leaving 260px PAST stationary at dock drops Echo before the far ledge'
    );
  });

  test('SYNC CORE expires at exact 4.8s timer on level2 so reaching portal >= 4.8s cannot win', () => {
    assert.equal(level2.portalExpireSec, 4.8);
    const state = createPhysicsState();
    let snap = createInitialSnapshot(level2, ANCHOR);
    const windows: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
    };

    // Place Echo right inside portal coordinates before 4.8s -> wins!
    const earlySnap = { ...snap, worldTime: 4.7, echo: { ...snap.echo, x: 675, y: 280, grounded: true } };
    const earlyNext = stepPhysics(earlySnap, level2, EMPTY_INPUT, windows, FIXED_STEP_SECONDS, createPhysicsState());
    assert.equal(earlyNext.levelCleared, true, 'portal is still active before 4.8s');

    // Place Echo right inside portal coordinates at/after 4.8s -> SYNC CORE gone, cannot win!
    const lateSnap = { ...snap, worldTime: 4.8, echo: { ...snap.echo, x: 675, y: 280, grounded: true } };
    const lateNext = stepPhysics(lateSnap, level2, EMPTY_INPUT, windows, FIXED_STEP_SECONDS, state);
    assert.equal(lateNext.levelCleared, false, 'SYNC CORE disappears after 4.8s and player cannot win');
  });

  test('full Level 2 ride mechanic: board in PAST, drag PAST along, and reach far ledge', () => {
    // Verify ride physics and tutorial progression cleanly across the pit
    const untimedLevel2 = { ...level2, portalExpireSec: undefined };
    const state = createPhysicsState();
    let snap = createInitialSnapshot(untimedLevel2, ANCHOR);
    const visitedTutorials = new Set<string>();
    if (snap.activeTutorialId) visitedTutorials.add(snap.activeTutorialId);

    for (let tick = 0; tick < 900; tick++) {
      const t = snap.worldTime;
      const pastX = t < 1.5 ? -360 : Math.max(100, Math.min(480, snap.echo.x - 100));
      const windows: Partial<Record<TimelineMode, WindowBounds>> = {
        present: makeWindow('present', 0, 0, 720, 480, 100),
        past: makeWindow('past', pastX, 200, 260, 260, 200),
      };

      let input: InputState = EMPTY_INPUT;
      if (t >= 1.5) {
        if (snap.echo.x < 140) {
          input =
            snap.echo.x > 88 && snap.echo.grounded
              ? { ...EMPTY_INPUT, right: true, jump: true }
              : { ...EMPTY_INPUT, right: true };
        } else if (snap.echo.x >= 565 && t >= 8.5) {
          input = { ...EMPTY_INPUT, right: true };
        }
      }

      snap = stepPhysics(snap, untimedLevel2, input, windows, FIXED_STEP_SECONDS, state);
      if (snap.activeTutorialId) visitedTutorials.add(snap.activeTutorialId);
      assert.equal(snap.echo.dead, false, `Echo should not die during guided playthrough (t=${t.toFixed(2)})`);
      if (snap.levelCleared) break;
    }

    assert.equal(snap.levelCleared, true, 'Echo should reach SYNC CORE');
    assert.deepEqual(
      [...visitedTutorials],
      ['l2-tut-1', 'l2-tut-2', 'l2-tut-3', 'l2-tut-4', 'l2-tut-5']
    );
  });
});
