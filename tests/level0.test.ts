import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialSnapshot, createPhysicsState, evaluateWorld, stepPhysics } from '../src/engine';
import { LEVELS, getLevelById } from '../src/levels';
import { level0 } from '../src/levels/level0';
import { level2 } from '../src/levels/level2';
import type { WindowBounds, WorldSnapshot } from '../src/shared/protocol';
import { getTimelineOffset, isWindowEnabled } from '../src/shared/types';
import { EMPTY_INPUT } from '../src/sync/input';
import { FIXED_STEP_SECONDS as DT } from '../src/sync/viewportLoop';

const ANCHOR = { x: 200, y: 120 };
const present: WindowBounds = {
  mode: 'present', viewportX: ANCHOR.x, viewportY: ANCHOR.y,
  width: 720, height: 480, focusedAt: 100, aliveAt: 100,
};
const past = (x: number, focusedAt = 200): WindowBounds => ({
  mode: 'past', viewportX: ANCHOR.x + x, viewportY: ANCHOR.y + 200,
  width: 260, height: 260, focusedAt, aliveAt: focusedAt,
});
const dockWindows = { present, past: past(100) };

function boardedSnapshot(worldTime = 1): WorldSnapshot {
  const initial = createInitialSnapshot(level0, ANCHOR);
  return { ...initial, worldTime, echo: { ...initial.echo, x: 145, grounded: true } };
}

test('Level 0 is the untimed two-window tutorial with Level 2 gap geometry', () => {
  assert.equal(LEVELS[0].id, 'level-0');
  assert.equal(getLevelById('level-0'), level0);
  assert.equal(level0.portalExpireSec, undefined);
  assert.deepEqual(level0.platforms, level2.platforms);
  assert.deepEqual(level0.spikes, level2.spikes);
  assert.deepEqual(level0.spawn, level2.spawn);
  assert.deepEqual(level0.portal, level2.portal);
  assert.equal(isWindowEnabled(level0, 'past'), true);
  assert.equal(isWindowEnabled(level0, 'future'), false);
  assert.equal(getTimelineOffset(level0, 'past'), -1);
  assert.equal(level0.movingPlatforms?.[0].departAt, 0);
  assert.equal(level0.movingPlatforms?.[0].waitForBoardingIn, 'past');
  assert.equal(level0.movingPlatforms?.[0].pauseForBoardingAtSec, 1);
  assert.equal(level0.movingPlatforms?.[0].boardingDelaySec, 1);
  assert.equal(level2.portalExpireSec, 4.8, 'the challenge level keeps its existing timer');
  assert.equal(level2.movingPlatforms?.[0].waitForBoardingIn, undefined);
});

test('the platform visibly departs before the clock clamps at one second and guidance appears', () => {
  const state = createPhysicsState();
  let snapshot = createInitialSnapshot(level0, ANCHOR);
  assert.equal(snapshot.activeTutorialId, null);
  assert.equal(evaluateWorld(level0, snapshot.worldTime, []).movingPlatforms[0].x, 125);
  for (let tick = 0; tick < 30; tick++) {
    snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, { present }, DT, state);
    assert.equal(snapshot.activeTutorialId, null);
  }
  assert.ok(Math.abs(snapshot.worldTime - 0.5) < 1e-12);
  assert.ok(Math.abs(evaluateWorld(level0, snapshot.worldTime, []).movingPlatforms[0].x - 165) < 1e-10);
  snapshot = stepPhysics({ ...snapshot, worldTime: 0.98 }, level0, EMPTY_INPUT, { present }, 0.05, state);
  assert.equal(snapshot.worldTime, 1, 'a frame crossing the boundary cannot overshoot the preview');
  assert.equal(snapshot.activeTutorialId, 'l0-tut-1');
  assert.equal(evaluateWorld(level0, snapshot.worldTime, []).movingPlatforms[0].x, 205);
  assert.equal(evaluateWorld(level0, snapshot.worldTime - 1, []).movingPlatforms[0].x, 125);
});

test('reading and aligning for more than ten seconds leaves the paused platform recoverable', () => {
  const state = createPhysicsState();
  let snapshot = createInitialSnapshot(level0, ANCHOR);
  for (let tick = 0; tick < 900; tick++) {
    snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, { present, past: past(-360) }, DT, state);
  }
  assert.equal(snapshot.worldTime, 1);
  assert.equal(snapshot.activeTutorialId, 'l0-tut-1');
  assert.equal(snapshot.echo.dead, false);
  for (let tick = 0; tick < 900; tick++) {
    snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
  }
  assert.equal(snapshot.worldTime, 1, 'alignment alone must not restart time');
  assert.equal(snapshot.activeTutorialId, 'l0-tut-2');
  assert.equal(state.boardingClockStarted, false);
  assert.equal(state.boardingHoldElapsedSec, 0);
  const startX = snapshot.echo.x;
  for (let tick = 0; tick < 15; tick++) {
    snapshot = stepPhysics(snapshot, level0, { ...EMPTY_INPUT, right: true }, dockWindows, DT, state);
  }
  assert.ok(snapshot.echo.x > startX, 'Echo controls continue while the platform and clock are frozen');
  assert.equal(snapshot.worldTime, 1);
});

test('early PAST boarding cannot skip the preview or accrue a boarding delay before the pause', () => {
  const state = createPhysicsState();
  let snapshot = boardedSnapshot(0);
  for (let tick = 1; tick <= 60; tick++) {
    snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
    assert.equal(state.boardingClockStarted, false);
    assert.equal(state.boardingHoldElapsedSec, 0);
    if (tick < 60) assert.equal(snapshot.activeTutorialId, null);
  }
  assert.equal(snapshot.worldTime, 1);
  assert.equal(snapshot.activeTutorialId, 'l0-tut-2');
  snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
  assert.equal(snapshot.worldTime, 1);
  assert.equal(state.boardingHoldElapsedSec, DT);
  assert.equal(snapshot.activeTutorialId, 'l0-tut-boarding');
});

test('only sustained boarding in PAST releases the clock after a full second of fixed steps', () => {
  const state = createPhysicsState();
  let snapshot = { ...createInitialSnapshot(level0, ANCHOR), worldTime: 1 };
  snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, { present, past: past(100, 50) }, DT, state);
  assert.equal(snapshot.activeTutorialId, 'l0-tut-1', 'an obscured PAST window does not signal readiness');
  snapshot = { ...snapshot, echo: { ...snapshot.echo, x: 225, grounded: true } };
  snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, { present }, DT, state);
  assert.equal(state.boardingClockStarted, false);
  assert.equal(state.boardingHoldElapsedSec, 0, 'boarding the PRESENT platform cannot start the hold');

  snapshot = boardedSnapshot();
  for (let tick = 1; tick <= 59; tick++) {
    snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
    assert.equal(snapshot.worldTime, 1);
    assert.equal(state.boardingClockStarted, false);
    assert.equal(snapshot.activeTutorialId, 'l0-tut-boarding');
  }
  const heldBeforeRefresh = state.boardingHoldElapsedSec;
  snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, 0, state);
  assert.equal(state.boardingHoldElapsedSec, heldBeforeRefresh, 'zero-dt refresh does not advance the hold');
  snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
  assert.equal(state.boardingClockStarted, true);
  assert.equal(snapshot.worldTime, 1, 'the final hold tick still belongs to the pause');
  assert.equal(snapshot.activeTutorialId, 'l0-tut-3');
  snapshot = stepPhysics(snapshot, level0, { ...EMPTY_INPUT, jump: true }, dockWindows, DT, state);
  assert.equal(snapshot.echo.grounded, false);
  assert.equal(snapshot.worldTime, 1 + DT);
  assert.equal(snapshot.activeTutorialId, 'l0-tut-3', 'after departure, jumps keep crossing guidance active');
  snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, { present }, DT, state);
  assert.ok(snapshot.worldTime > 1 + DT, 'completed departure remains latched even if the lens moves');
});

for (const interruption of ['jump', 'lens movement'] as const) {
  test(`${interruption} during the boarding pause resets its delay instead of launching without Echo`, () => {
    const state = createPhysicsState();
    let snapshot = boardedSnapshot();
    for (let tick = 0; tick < 30; tick++) {
      snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
    }
    assert.ok(Math.abs(state.boardingHoldElapsedSec - 0.5) < 1e-12);
    snapshot = stepPhysics(snapshot, level0,
      interruption === 'jump' ? { ...EMPTY_INPUT, jump: true } : EMPTY_INPUT,
      interruption === 'jump' ? dockWindows : { present }, DT, state);
    assert.equal(state.boardingHoldElapsedSec, 0);
    assert.equal(state.boardingClockStarted, false);
    assert.equal(snapshot.worldTime, 1);

    snapshot = boardedSnapshot();
    for (let tick = 0; tick < 59; tick++) {
      snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
    }
    assert.equal(state.boardingClockStarted, false, 'returning requires a fresh full hold');
    snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
    assert.equal(state.boardingClockStarted, true);
    assert.equal(snapshot.worldTime, 1);
  });
}

test('the actual Level 0 config can be completed using PAST after a long reading delay', () => {
  // Exercise the implicit per-level transient state used by GameViewport without altering the level.
  let snapshot = createInitialSnapshot(level0, ANCHOR);
  const visited = new Set<string>();
  for (let tick = 0; tick < 900; tick++) {
    snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, { present }, DT);
    if (snapshot.activeTutorialId) visited.add(snapshot.activeTutorialId);
  }
  for (let tick = 0; tick < 900; tick++) {
    const windows = { present, past: past(Math.max(100, Math.min(480, snapshot.echo.x - 100))) };
    let input = EMPTY_INPUT;
    if (tick > 60 && snapshot.echo.x < 145) {
      input = { ...EMPTY_INPUT, right: true, jump: snapshot.echo.x > 88 && snapshot.echo.grounded };
    } else if (snapshot.echo.x >= 565 && snapshot.worldTime >= 6.3) {
      input = { ...EMPTY_INPUT, right: true };
    }
    snapshot = stepPhysics(snapshot, level0, input, windows, DT);
    if (snapshot.activeTutorialId) visited.add(snapshot.activeTutorialId);
    assert.equal(snapshot.echo.dead, false, `guided tutorial crossing failed at tick ${tick}`);
    if (snapshot.levelCleared) break;
  }
  assert.equal(snapshot.levelCleared, true);
  assert.ok(snapshot.worldTime > 4.8, 'completion remains possible after the challenge level deadline');
  assert.deepEqual([...visited], ['l0-tut-1', 'l0-tut-2', 'l0-tut-boarding', 'l0-tut-3', 'l0-tut-4', 'l0-tut-5']);
});

for (const recovery of ['restart', 'respawn'] as const) {
  test(`${recovery} resets preview and boarding delay before restoring the waiting platform`, () => {
    const state = createPhysicsState();
    let snapshot = boardedSnapshot();
    for (let tick = 0; tick < 61; tick++) {
      snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
    }
    assert.equal(state.boardingClockStarted, true);
    assert.ok(snapshot.worldTime > 1);
    if (recovery === 'restart') {
      snapshot = stepPhysics(snapshot, level0, { ...EMPTY_INPUT, restart: true }, { present }, DT, state);
    } else {
      for (let tick = 0; tick < 120 && state.boardingClockStarted; tick++) {
        snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, { present }, DT, state);
      }
    }
    assert.equal(state.boardingClockStarted, false);
    assert.equal(state.boardingHoldElapsedSec, 0);
    assert.equal(snapshot.worldTime, 0);
    assert.equal(snapshot.echo.x, level0.spawn.x);
    assert.equal(snapshot.echo.dead, false);
    assert.equal(snapshot.activeTutorialId, null);
    for (let tick = 0; tick < 900; tick++) {
      snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, { present }, DT, state);
    }
    assert.equal(snapshot.worldTime, 1);
    assert.equal(snapshot.activeTutorialId, 'l0-tut-1');
    snapshot = stepPhysics(snapshot, level0, EMPTY_INPUT, dockWindows, DT, state);
    assert.equal(snapshot.activeTutorialId, 'l0-tut-2');
    assert.equal(state.boardingHoldElapsedSec, 0);
  });
}
