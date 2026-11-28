import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  createInitialSnapshot,
  createPhysicsState,
  evaluateWorld,
  stepPhysics,
} from '../src/engine';
import { LEVELS, getLevelById } from '../src/levels';
import { level3 } from '../src/levels/level3';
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

describe('Level 3: Quantum Strike', () => {
  test('registers level-3 with PAST disabled and 260x260 +2.5s FUTURE with 4s cooldown', () => {
    assert.ok(LEVELS.some((l) => l.id === 'level-3'));
    assert.equal(getLevelById('level-3').id, 'level-3');
    assert.equal(isWindowEnabled(level3, 'past'), false);
    assert.equal(isWindowEnabled(level3, 'present'), true);
    assert.equal(isWindowEnabled(level3, 'future'), true);
    assert.equal(getTimelineOffset(level3, 'future'), 2.5);
    assert.equal(level3.windows?.future?.width, 260);
    assert.equal(level3.windows?.future?.height, 260);
    assert.equal(level3.windows?.future?.cooldownSec, 4.0);
  });

  test('cannot sneak unobserved through Zone 1 or Zone 2', () => {
    const windowsPresentOnly: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      // Parked off-level so no pair is observed
      future: makeWindow('future', 800, 0, 260, 260, 50),
    };

    // Unobserved Zone 1: even trying every possible start delay after spawn cannot sprint 115..375 unobserved
    for (let waitTicks = 0; waitTicks < 140; waitTicks += 10) {
      const s = createPhysicsState();
      let snap = createInitialSnapshot(level3, ANCHOR);
      for (let i = 0; i < waitTicks; i++) {
        snap = stepPhysics(snap, level3, EMPTY_INPUT, windowsPresentOnly, FIXED_STEP_SECONDS, s);
      }
      let diedInZ1 = false;
      for (let i = 0; i < 240; i++) {
        const input: InputState =
          i % 45 === 10 ? { ...EMPTY_INPUT, right: true, jump: true } : { ...EMPTY_INPUT, right: true };
        snap = stepPhysics(snap, level3, input, windowsPresentOnly, FIXED_STEP_SECONDS, s);
        if (snap.echo.dead) {
          diedInZ1 = true;
          break;
        }
        if (snap.echo.x >= 385) break;
      }
      assert.equal(diedInZ1, true, `Echo must not pass Zone 1 unobserved (waitTicks=${waitTicks})`);
    }

    // Unobserved Zone 2: starting right on the edge at every wait timing cannot cross both 80px spots in 1.2s gap
    for (let waitTicks = 0; waitTicks < 170; waitTicks += 15) {
      const s = createPhysicsState();
      let snap = createInitialSnapshot(level3, ANCHOR);
      snap.echo.x = 435;
      snap.echo.grounded = true;
      for (let i = 0; i < waitTicks; i++) {
        snap = stepPhysics(snap, level3, EMPTY_INPUT, windowsPresentOnly, FIXED_STEP_SECONDS, s);
      }
      let diedInZ2 = false;
      for (let i = 0; i < 150; i++) {
        snap = stepPhysics(
          snap,
          level3,
          { ...EMPTY_INPUT, right: true },
          windowsPresentOnly,
          FIXED_STEP_SECONDS,
          s
        );
        if (snap.echo.dead) {
          diedInZ2 = true;
          break;
        }
        if (snap.echo.x >= 630) break;
      }
      assert.equal(diedInZ2, true, `Echo must not cross Zone 2 unobserved (waitTicks=${waitTicks})`);
    }
  });

  test('observing in FUTURE collapses visually only in FUTURE, keeps PRESENT blue, and triggers 4s cooldown', () => {
    const state = createPhysicsState();
    let snap = createInitialSnapshot(level3, ANCHOR);
    const windows: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      future: makeWindow('future', 115, 140, 260, 260, 200),
    };

    // Advance until Z1 pair is observed inside FUTURE (k=1 launches at 2.8s in FUTURE -> t=0.3s)
    for (let i = 0; i < 60; i++) {
      snap = stepPhysics(
        snap,
        level3,
        EMPTY_INPUT,
        windows,
        FIXED_STEP_SECONDS,
        state,
        resolveTimelineAt,
        () => 0.1 // forces outcome 'a' (low real, high ghost)
      );
      if (snap.eventLog.some((e) => e.type === 'PAIR_OBSERVED')) break;
    }

    const obs = snap.eventLog.find((e) => e.type === 'PAIR_OBSERVED');
    assert.ok(obs && obs.type === 'PAIR_OBSERVED');
    assert.equal(obs.entityId, 'z1');
    assert.equal(obs.outcome, 'a');
    assert.equal(snap.futureStatus?.coolingDown, false);

    // FUTURE renders collapsed-real ('a') vs collapsed-ghost ('b'); PRESENT still renders both 'superposed'
    const futView = evaluateWorld(
      level3,
      snap.worldTime + getTimelineOffset(level3, 'future'),
      snap.eventLog,
      { isFutureView: true, worldTime: snap.worldTime }
    );
    const lowFut = futView.quantumHazards.find((h) => h.cycleIndex === obs.cycleIndex && h.branch === 'a');
    const highFut = futView.quantumHazards.find((h) => h.cycleIndex === obs.cycleIndex && h.branch === 'b');
    assert.equal(lowFut?.visual, 'collapsed-real');
    assert.equal(lowFut?.lethal, true);
    assert.equal(highFut?.visual, 'collapsed-ghost');
    assert.equal(highFut?.lethal, false);

    // At launch time in PRESENT, both render superposed (blue) but only 'a' (low) is lethal!
    const launchPresentT = 0.6 + obs.cycleIndex * 2.6 + 0.1;
    const presView = evaluateWorld(level3, launchPresentT, snap.eventLog, {
      isFutureView: false,
      worldTime: launchPresentT,
    });
    const lowPres = presView.quantumHazards.find((h) => h.cycleIndex === obs.cycleIndex && h.branch === 'a');
    const highPres = presView.quantumHazards.find((h) => h.cycleIndex === obs.cycleIndex && h.branch === 'b');
    assert.equal(lowPres?.visual, 'superposed');
    assert.equal(highPres?.visual, 'superposed');
    assert.equal(lowPres?.lethal, true);
    assert.equal(highPres?.lethal, false);

    // 1.1s after observation, FUTURE enters 4.0s cooldown and cannot observe again while recharging
    for (let i = 0; i < 70; i++) {
      snap = stepPhysics(snap, level3, EMPTY_INPUT, windows, FIXED_STEP_SECONDS, state);
    }
    assert.equal(snap.futureStatus?.coolingDown, true);
    assert.ok((snap.futureStatus?.remainingSec ?? 0) > 3.5);
    assert.equal(snap.activeTutorialId, 'l3-tut-3');
  });

  test('full Level 3 playthrough clears both outcomes (Z1-low + Z2-A, and Z1-high + Z2-B)', () => {
    for (const [z1Pick, z2Pick] of [
      ['a', 'a'],
      ['b', 'b'],
    ] as const) {
      const state = createPhysicsState();
      let snap = createInitialSnapshot(level3, ANCHOR);
      const visited = new Set<string>();
      if (snap.activeTutorialId) visited.add(snap.activeTutorialId);

      for (let tick = 0; tick < 1400; tick++) {
        const obsZ1 = snap.eventLog.find(
          (e): e is Extract<typeof e, { type: 'PAIR_OBSERVED' }> =>
            e.type === 'PAIR_OBSERVED' && e.entityId === 'z1'
        );
        const obsZ2 = snap.eventLog.find(
          (e): e is Extract<typeof e, { type: 'PAIR_OBSERVED' }> =>
            e.type === 'PAIR_OBSERVED' && e.entityId === 'z2'
        );

        // Place FUTURE over Z1 before Z1 observed, then move off to Z2 (x=440..700) after mid-pad reached
        const futX = !obsZ1 ? 115 : !obsZ2 && snap.echo.x >= 380 ? 440 : 800;
        const windows: Partial<Record<TimelineMode, WindowBounds>> = {
          present: makeWindow('present', 0, 0, 720, 480, 100),
          future: makeWindow('future', futX, 140, 260, 260, 200),
        };

        let input: InputState = EMPTY_INPUT;
        if (obsZ1 && snap.echo.x < 410) {
          // Wait for observed cycle k in PRESENT: launchAt = 0.6 + k * 2.6
          const launchAt = 0.6 + obsZ1.cycleIndex * 2.6;
          if (snap.worldTime >= launchAt - 0.15) {
            input = { ...EMPTY_INPUT, right: true };
            // If real missile is 'a' (low), jump when skimmer approaches Echo!
            if (z1Pick === 'a' && snap.echo.x > 115 && snap.echo.x < 280 && snap.echo.grounded) {
              const presentWorld = evaluateWorld(level3, snap.worldTime, snap.eventLog);
              const lowSkim = presentWorld.quantumHazards.find(
                (h) => h.zoneId === 'z1' && h.cycleIndex === obsZ1.cycleIndex && h.branch === 'a'
              );
              if (lowSkim && lowSkim.x - (snap.echo.x + 26) < 60 && lowSkim.x + lowSkim.w > snap.echo.x) {
                input.jump = true;
              }
            }
          }
        } else if (snap.echo.x >= 410 && !obsZ2) {
          // Wait safely outside FUTURE (x=410..436 < 440) until FUTURE recharges & observes Z2
        } else if (obsZ2) {
          const strikeAt = 1.2 + obsZ2.cycleIndex * 2.7;
          const strikeEnd = strikeAt + 1.5;
          if (z2Pick === 'a') {
            // Spot A is real, Spot B (545..625) is harmless: run into B during gap, wait out strike, then exit!
            if (snap.echo.x < 572 && snap.worldTime >= strikeAt - 1.15) {
              input = { ...EMPTY_INPUT, right: true };
            } else if (snap.worldTime >= strikeEnd) {
              input = { ...EMPTY_INPUT, right: true };
            }
          } else {
            // Spot B is real, Spot A (465..545) is harmless: stand in A until strike finishes, then sprint to portal!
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
          level3,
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

      assert.equal(snap.levelCleared, true, `Should clear Level 3 for (${z1Pick},${z2Pick})`);
      assert.ok(visited.has('l3-tut-1') && visited.has('l3-tut-2') && visited.has('l3-tut-5') && visited.has('l3-tut-6'));
    }
  });
});
