import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  createInitialSnapshot,
  createPhysicsState,
  evaluateWorld,
  stepPhysics,
} from '../src/engine';
import { LEVELS, getLevelById } from '../src/levels';
import { level4 } from '../src/levels/level4';
import { type InputState, type WindowBounds } from '../src/shared/protocol';
import { getTimelineOffset, isWindowEnabled, type TimelineMode } from '../src/shared/types';
import { EMPTY_INPUT } from '../src/sync/input';
import { FIXED_STEP_SECONDS } from '../src/sync/viewportLoop';
import { resolveTimelineAt } from '../src/sync/overlap';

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

describe('Level 4: Quantum Strike', () => {
  test('registers level-4 with PAST disabled and narrow 160x260 +2.5s FUTURE spyglass', () => {
    assert.ok(LEVELS.some((l) => l.id === 'level-4'));
    assert.equal(getLevelById('level-4').id, 'level-4');
    assert.equal(isWindowEnabled(level4, 'past'), false);
    assert.equal(isWindowEnabled(level4, 'present'), true);
    assert.equal(isWindowEnabled(level4, 'future'), true);
    assert.equal(getTimelineOffset(level4, 'future'), 2.5);
    assert.equal(level4.windows?.future?.width, 160);
    assert.equal(level4.windows?.future?.height, 260);
  });

  test('unobserved Zone 1 missiles kill Echo whether running low or jumping high', () => {
    for (const doJump of [false, true]) {
      const state = createPhysicsState();
      let snap = createInitialSnapshot(level4, ANCHOR);
      const windows: Partial<Record<TimelineMode, WindowBounds>> = {
        present: makeWindow('present', 0, 0, 720, 480, 100),
        future: makeWindow('future', 800, 0, 160, 260, 50),
      };

      let died = false;
      for (let tick = 0; tick < 220; tick++) {
        const input: InputState = {
          ...EMPTY_INPUT,
          right: true,
          jump: doJump && snap.echo.x > 160 && snap.echo.x < 330,
        };
        snap = stepPhysics(snap, level4, input, windows, FIXED_STEP_SECONDS, state);
        if (snap.echo.dead) {
          died = true;
          break;
        }
      }
      assert.equal(died, true, `Should die unobserved (jump=${doJump})`);
    }
  });

  test('FUTURE observation collapses pair to red + fading ghost while PRESENT keeps blue disguise', () => {
    const state = createPhysicsState();
    let snap = createInitialSnapshot(level4, ANCHOR);
    const windows: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      future: makeWindow('future', 180, 140, 160, 260, 200),
    };

    // Wait until FUTURE (+2.5s) observes a Zone 1 missile launch
    for (let tick = 0; tick < 90; tick++) {
      snap = stepPhysics(
        snap,
        level4,
        EMPTY_INPUT,
        windows,
        FIXED_STEP_SECONDS,
        state,
        resolveTimelineAt,
        () => 0.1 // Deterministic outcome 'a' (low real, high ghost)
      );
      if (snap.eventLog.some((e) => e.type === 'PAIR_OBSERVED')) break;
    }

    const obs = snap.eventLog.find(
      (e): e is Extract<typeof e, { type: 'PAIR_OBSERVED' }> => e.type === 'PAIR_OBSERVED'
    );
    assert.ok(obs, 'Zone 1 pair should be observed inside FUTURE spyglass');
    assert.equal(obs.entityId, 'z1');
    assert.equal(obs.outcome, 'a');
    assert.equal(snap.activeTutorialId, 'l4-tut-2');

    // In FUTURE view immediately after collapse: low='collapsed-real', high='collapsed-ghost'
    const futureT = snap.worldTime + 2.5;
    const futView = evaluateWorld(level4, futureT, snap.eventLog, {
      isFutureView: true,
      worldTime: snap.worldTime,
    });
    const lowFut = futView.quantumHazards.find(
      (h) => h.zoneId === 'z1' && h.cycleIndex === obs.cycleIndex && h.branch === 'a'
    );
    const highFut = futView.quantumHazards.find(
      (h) => h.zoneId === 'z1' && h.cycleIndex === obs.cycleIndex && h.branch === 'b'
    );
    assert.equal(lowFut?.visual, 'collapsed-real');
    assert.equal(lowFut?.lethal, true);
    assert.equal(highFut?.visual, 'collapsed-ghost');
    assert.equal(highFut?.lethal, false);

    // Ghost fades out after 0.3s in FUTURE
    const fadedFutView = evaluateWorld(level4, futureT + 0.05, snap.eventLog, {
      isFutureView: true,
      worldTime: snap.worldTime + 0.35,
    });
    assert.equal(
      fadedFutView.quantumHazards.some(
        (h) => h.zoneId === 'z1' && h.cycleIndex === obs.cycleIndex && h.branch === 'b'
      ),
      false
    );

    // In PRESENT when that cycle arrives, both still appear 'superposed' (blue) while only 'a' is lethal
    const launchAt = 0.6 + obs.cycleIndex * 2.6 + 0.2;
    const presView = evaluateWorld(level4, launchAt, snap.eventLog, {
      isFutureView: false,
      worldTime: launchAt,
    });
    const lowPres = presView.quantumHazards.find(
      (h) => h.zoneId === 'z1' && h.cycleIndex === obs.cycleIndex && h.branch === 'a'
    );
    const highPres = presView.quantumHazards.find(
      (h) => h.zoneId === 'z1' && h.cycleIndex === obs.cycleIndex && h.branch === 'b'
    );
    assert.equal(lowPres?.visual, 'superposed');
    assert.equal(highPres?.visual, 'superposed');
    assert.equal(lowPres?.lethal, true);
    assert.equal(highPres?.lethal, false);
  });

  test('full Level 4 playthrough clears both outcomes (Z1-low + Z2-A, and Z1-high + Z2-B)', () => {
    for (const [z1Pick, z2Pick] of [
      ['a', 'a'],
      ['b', 'b'],
    ] as const) {
      const state = createPhysicsState();
      let snap = createInitialSnapshot(level4, ANCHOR);
      const visited = new Set<string>();
      if (snap.activeTutorialId) visited.add(snap.activeTutorialId);

      for (let tick = 0; tick < 1200; tick++) {
        const obsZ1 = snap.eventLog.find(
          (e): e is Extract<typeof e, { type: 'PAIR_OBSERVED' }> =>
            e.type === 'PAIR_OBSERVED' && e.entityId === 'z1'
        );
        const obsZ2 = snap.eventLog.find(
          (e): e is Extract<typeof e, { type: 'PAIR_OBSERVED' }> =>
            e.type === 'PAIR_OBSERVED' && e.entityId === 'z2'
        );

        // Place 160x260 FUTURE spyglass over Z1 until observed, then over Z2 (465..625) once mid-pad reached
        const futX = !obsZ1 ? 180 : !obsZ2 && snap.echo.x >= 380 ? 465 : 800;
        const windows: Partial<Record<TimelineMode, WindowBounds>> = {
          present: makeWindow('present', 0, 0, 720, 480, 100),
          future: makeWindow('future', futX, 140, 160, 260, 200),
        };

        let input: InputState = EMPTY_INPUT;
        if (obsZ1 && snap.echo.x < 410) {
          const launchAt = 0.6 + obsZ1.cycleIndex * 2.6;
          if (snap.worldTime >= launchAt - 0.15) {
            input = { ...EMPTY_INPUT, right: true };
            if (z1Pick === 'a' && snap.echo.x > 115 && snap.echo.x < 280 && snap.echo.grounded) {
              const presentWorld = evaluateWorld(level4, snap.worldTime, snap.eventLog);
              const lowSkim = presentWorld.quantumHazards.find(
                (h) => h.zoneId === 'z1' && h.cycleIndex === obsZ1.cycleIndex && h.branch === 'a'
              );
              if (lowSkim && lowSkim.x - (snap.echo.x + 26) < 60 && lowSkim.x + lowSkim.w > snap.echo.x) {
                input.jump = true;
              }
            }
          }
        } else if (snap.echo.x >= 410 && !obsZ2) {
          // Wait on safe mid-pad until FUTURE observes Zone 2
        } else if (obsZ2) {
          const strikeAt = 1.2 + obsZ2.cycleIndex * 2.7;
          const strikeEnd = strikeAt + 1.5;
          if (z2Pick === 'a') {
            if (snap.echo.x < 572 && snap.worldTime >= strikeAt - 1.15) {
              input = { ...EMPTY_INPUT, right: true };
            } else if (snap.worldTime >= strikeEnd) {
              input = { ...EMPTY_INPUT, right: true };
            }
          } else {
            if (snap.echo.x < 505 && snap.worldTime >= strikeAt - 1.15) {
              input = { ...EMPTY_INPUT, right: true };
            } else if (snap.worldTime >= strikeEnd) {
              input = { ...EMPTY_INPUT, right: true };
            }
          }
        }

        const rng = () => (!obsZ1 ? (z1Pick === 'a' ? 0.1 : 0.9) : z2Pick === 'a' ? 0.1 : 0.9);
        snap = stepPhysics(
          snap,
          level4,
          input,
          windows,
          FIXED_STEP_SECONDS,
          state,
          resolveTimelineAt,
          rng
        );
        if (snap.activeTutorialId) visited.add(snap.activeTutorialId);
        assert.equal(
          snap.echo.dead,
          false,
          `Echo should survive (${z1Pick},${z2Pick}) at t=${snap.worldTime.toFixed(2)}, x=${snap.echo.x.toFixed(1)}`
        );
        if (snap.levelCleared) break;
      }

      assert.equal(snap.levelCleared, true, `Should clear Level 4 for (${z1Pick},${z2Pick})`);
      assert.ok(
        visited.has('l4-tut-1') &&
          visited.has('l4-tut-2') &&
          visited.has('l4-tut-3') &&
          visited.has('l4-tut-4') &&
          visited.has('l4-tut-5')
      );
    }
  });
});
