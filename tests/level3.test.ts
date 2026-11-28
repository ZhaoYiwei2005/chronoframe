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

describe('Level 3: Five Beams', () => {
  test('registers level-3 with PAST disabled and 360x340 +4.0s FUTURE', () => {
    assert.ok(LEVELS.some((l) => l.id === 'level-3'));
    assert.equal(getLevelById('level-3').id, 'level-3');
    assert.equal(isWindowEnabled(level3, 'past'), false);
    assert.equal(isWindowEnabled(level3, 'present'), true);
    assert.equal(isWindowEnabled(level3, 'future'), true);
    assert.equal(getTimelineOffset(level3, 'future'), 4.0);
    assert.equal(level3.windows?.future?.width, 360);
    assert.equal(level3.windows?.future?.height, 340);
  });

  test('limits Rounds 1-3 safe slots to a non-repeating permutation of the middle three (2, 3, 4), locking Laser 1 & 5 after Round 1 entry', () => {
    for (const rVal of [0.0, 0.34, 0.67, 0.99]) {
      const snap = createInitialSnapshot(level3, ANCHOR, () => rVal);
      assert.ok(snap.laserSequence);
      assert.equal(snap.laserSequence.length, 4);
      const middle = snap.laserSequence.slice(0, 3);
      assert.deepEqual([...middle].sort((a, b) => a - b), [1, 2, 3], `must permute [1,2,3], got ${middle}`);
      assert.equal(snap.laserSequence[3], 4);
    }
    const seenPerms = new Set<string>();
    for (const r0 of [0.1, 0.5, 0.9]) {
      for (const r1 of [0.1, 0.9]) {
        const draws = [r0, r1, 0.5];
        let i = 0;
        const snap = createInitialSnapshot(level3, ANCHOR, () => draws[i++]);
        const middle = snap.laserSequence!.slice(0, 3);
        assert.equal(new Set(middle).size, 3);
        seenPerms.add(middle.join(','));
      }
    }
    assert.equal(seenPerms.size, 6, 'all 6 permutations of middle three bays should occur');

    const seq = [2, 1, 3, 4];

    // t = 1.0: initial lock — all 5 ON
    const init = evaluateWorld(level3, 1.0, [], { laserSequence: seq }).laserSequences[0];
    assert.equal(init.phase, 'initial-lock');
    assert.deepEqual(
      init.slots.map((s) => s.active),
      [true, true, true, true, true]
    );

    // t = 2.8 in FUTURE (+4.0s -> 6.8s): previews Round 1 hold (3.0+3.5=6.5..9.5, middle slot index 2 safe!)
    const futR1 = evaluateWorld(level3, 2.8 + 4.0, [], { laserSequence: seq }).laserSequences[0];
    assert.equal(futR1.phase, 'hold');
    assert.equal(futR1.round, 1);
    assert.equal(futR1.safeSlotIndex, 2);
    assert.deepEqual(
      futR1.slots.map((s) => s.active),
      [true, true, false, true, true]
    );

    // t = 4.0 in PRESENT: Round 1 move — entry Laser 1 + middle 3 OFF, Exit Laser 5 ON
    const moveR1 = evaluateWorld(level3, 4.0, [], { laserSequence: seq }).laserSequences[0];
    assert.equal(moveR1.phase, 'move');
    assert.deepEqual(
      moveR1.slots.map((s) => s.active),
      [false, false, false, false, true]
    );

    // t = 10.0 in PRESENT: Round 2 move (3.0+6.5=9.5..13.0) — BOTH Laser 1 and Exit Laser 5 stay ON, only middle 3 OFF!
    const moveR2 = evaluateWorld(level3, 10.0, [], { laserSequence: seq }).laserSequences[0];
    assert.equal(moveR2.phase, 'move');
    assert.equal(moveR2.round, 2);
    assert.deepEqual(
      moveR2.slots.map((s) => s.active),
      [true, false, false, false, true]
    );

    // t = 23.0 in PRESENT: Round 4 final move (3.0+3*6.5=22.5..26.0) — Laser 1 stays ON, middle 3 + Exit 5 OFF
    const moveR4 = evaluateWorld(level3, 23.0, [], { laserSequence: seq }).laserSequences[0];
    assert.equal(moveR4.phase, 'move');
    assert.equal(moveR4.round, 4);
    assert.deepEqual(
      moveR4.slots.map((s) => s.active),
      [true, false, false, false, false]
    );

    // t = 26.5 in PRESENT: Round 4 exit-open — front 4 ON, Exit 5 permanently OFF
    const exitR4 = evaluateWorld(level3, 26.5, [], { laserSequence: seq }).laserSequences[0];
    assert.equal(exitR4.phase, 'exit-open');
    assert.deepEqual(
      exitR4.slots.map((s) => s.active),
      [true, true, true, true, false]
    );
  });

  test('walking through an OFF laser inside FUTURE is safe (matches Level 1 timeline lens rule)', () => {
    const state = createPhysicsState();
    let snap = createInitialSnapshot(level3, ANCHOR, () => 0.5); // [2, 2, 2, 4]
    const windows: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      // Covers Echo (y=280..320) and Laser 1..4 at NOW=0..2s where FUTURE (+4s) has Laser 1 OFF
      future: makeWindow('future', 90, 60, 360, 340, 200),
    };

    // Walk right through Laser 1 during NOW = 0..1.6s while PRESENT is in ALL ON lock
    for (let i = 0; i < 95; i++) {
      snap = stepPhysics(
        snap,
        level3,
        { ...EMPTY_INPUT, right: true },
        windows,
        FIXED_STEP_SECONDS,
        state
      );
      assert.equal(snap.echo.dead, false, `Echo must survive OFF laser inside FUTURE at t=${snap.worldTime.toFixed(2)}`);
    }
    assert.ok(snap.echo.x >= 200, 'Echo walked cleanly past Laser 1 while covered by FUTURE');
  });

  test('an active laser touching only Echo head inside FUTURE still kills Echo', () => {
    const state = createPhysicsState();
    // Deterministic rng [0, 0, 0, 4] -> Round 1 safe is slot 1, so slot 2 & 3 are ON in Round 1 hold (NOW+4s >= 6.5s)
    let snap = createInitialSnapshot(level3, ANCHOR, () => 0.05);
    const presentOnly: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
    };

    // Wait until t = 3.2s (Round 1 move in PRESENT: Laser 1..4 all OFF) and walk into Laser 1 (x=130..210)
    for (let i = 0; i < 245; i++) {
      const input: InputState =
        snap.worldTime >= 3.05 && snap.echo.x < 155 ? { ...EMPTY_INPUT, right: true } : EMPTY_INPUT;
      snap = stepPhysics(snap, level3, input, presentOnly, FIXED_STEP_SECONDS, state);
    }
    assert.ok(snap.echo.x >= 145 && snap.echo.x <= 200, 'Echo is standing inside OFF Laser 1 in PRESENT');
    assert.equal(snap.echo.dead, false);

    // Drag FUTURE window down just enough to touch Echo's head (bottom at y=292, Echo top is y=280, center is y=300)
    // At t > 4.0s, FUTURE (+4s > 8.0s) has Laser 1 ON while PRESENT still has Laser 1 OFF!
    const headTouchWindows: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      future: makeWindow('future', 110, -48, 360, 340, 200), // bottom = 292
    };
    snap = stepPhysics(snap, level3, EMPTY_INPUT, headTouchWindows, FIXED_STEP_SECONDS, state);
    assert.equal(snap.echo.dead, true, 'Active FUTURE laser touching Echo head (y=280..292) must kill Echo');
  });

  test('cannot wait outside past Round 1 entry or rush past Laser 5 early', () => {
    const windowsPresentOnly: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      // Upper-beam peek (y=40..250, above Echo y=280..320) so FUTURE doesn't override floor beams
      future: makeWindow('future', 130, 40, 360, 210, 200),
    };

    // Trying to wait outside until Round 4 leaves Echo locked behind Laser 1
    const waitState = createPhysicsState();
    let waitSnap = createInitialSnapshot(level3, ANCHOR, () => 0.5);
    for (let i = 0; i < 1500; i++) {
      const input: InputState =
        waitSnap.worldTime >= 22.7 ? { ...EMPTY_INPUT, right: true } : EMPTY_INPUT;
      waitSnap = stepPhysics(waitSnap, level3, input, windowsPresentOnly, FIXED_STEP_SECONDS, waitState);
      if (waitSnap.echo.dead) break;
    }
    assert.equal(waitSnap.levelCleared, false, 'waiting outside cannot clear the level');
    assert.ok(waitSnap.echo.dead || waitSnap.echo.x < 130, 'Laser 1 blocks late entry permanently');

    // Trying to rush past Exit Laser 5 in Round 1 dies at Laser 5
    const rushState = createPhysicsState();
    let rushSnap = createInitialSnapshot(level3, ANCHOR, () => 0.99); // [3, 3, 3, 4]
    let diedAtExitLaser = false;
    for (let i = 0; i < 500; i++) {
      const input: InputState =
        rushSnap.worldTime >= 3.1 || rushSnap.echo.x < 98 ? { ...EMPTY_INPUT, right: true } : EMPTY_INPUT;
      rushSnap = stepPhysics(rushSnap, level3, input, windowsPresentOnly, FIXED_STEP_SECONDS, rushState);
      if (rushSnap.echo.dead) {
        diedAtExitLaser = true;
        break;
      }
    }
    assert.equal(diedAtExitLaser, true, 'Laser 5 remains active through Rounds 1-3');
    assert.ok(rushSnap.echo.x >= 430, 'Echo reached Laser 5 before dying there');
  });

  test('full 4-round playthrough across permutation [3, 1, 2, 4] reaches SYNC CORE', () => {
    // Deterministic rng picks permutation [3, 1, 2, 4] (Slot 4 -> Slot 2 -> Slot 3 -> Exit 5)
    const picks = [0.99, 0.05, 0.99];
    let pickIdx = 0;
    const rng = () => picks[pickIdx++ % picks.length];

    const state = createPhysicsState();
    let snap = createInitialSnapshot(level3, ANCHOR, rng);
    assert.deepEqual(snap.laserSequence, [3, 1, 2, 4]);

    const visited = new Set<string>();
    if (snap.activeTutorialId) visited.add(snap.activeTutorialId);

    // Peek over upper beams (y=40..250) so FUTURE previews next round without shifting floor collision
    const windows: Partial<Record<TimelineMode, WindowBounds>> = {
      present: makeWindow('present', 0, 0, 720, 480, 100),
      future: makeWindow('future', 130, 40, 360, 210, 200),
    };

    for (let tick = 0; tick < 2000; tick++) {
      const presentEval = evaluateWorld(level3, snap.worldTime, snap.eventLog, {
        laserSequence: snap.laserSequence,
      }).laserSequences[0];

      let targetX = 100;
      if (presentEval.phase === 'move') {
        const slotIdx = snap.laserSequence![presentEval.round - 1];
        targetX = presentEval.round === 4 ? 660 : 130 + slotIdx * 80 + 27;
      } else if (presentEval.phase === 'hold') {
        const slotIdx = snap.laserSequence![presentEval.round - 1];
        targetX = 130 + slotIdx * 80 + 27;
      } else if (presentEval.phase === 'exit-open') {
        targetX = 660;
      }

      const input: InputState = { ...EMPTY_INPUT };
      if (snap.echo.x < targetX - 4) input.right = true;
      else if (snap.echo.x > targetX + 4) input.left = true;

      snap = stepPhysics(snap, level3, input, windows, FIXED_STEP_SECONDS, state);
      if (snap.activeTutorialId) visited.add(snap.activeTutorialId);
      assert.equal(
        snap.echo.dead,
        false,
        `Echo survived at t=${snap.worldTime.toFixed(2)} x=${snap.echo.x.toFixed(1)}`
      );
      if (snap.levelCleared) break;
    }

    assert.equal(snap.levelCleared, true, 'Echo should clear Level 3 after Round 4');
    assert.deepEqual(
      [...visited],
      ['l3-tut-1', 'l3-tut-2', 'l3-tut-3', 'l3-tut-4', 'l3-tut-5']
    );
  });
});
