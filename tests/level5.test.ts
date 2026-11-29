import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createInitialSnapshot, createPhysicsState, evaluateWorld, stepPhysics } from '../src/engine';
import type { PhysicsTransientState } from '../src/engine';
import { getActiveLadders, resolveMechanisms } from '../src/engine/mechanisms';
import { LEVELS, getLevelById } from '../src/levels';
import { level5 } from '../src/levels/level5';
import type { InputState, WindowBounds, WorldSnapshot } from '../src/shared/protocol';
import { getTimelineOffset, type TimelineMode, type WorldEvent } from '../src/shared/types';
import { EMPTY_INPUT, codesToInputState } from '../src/sync/input';
import { resolveTimelineAt } from '../src/sync/overlap';
import { FIXED_STEP_SECONDS } from '../src/sync/viewportLoop';

const ANCHOR = { x: 100, y: 60 };
const DT = FIXED_STEP_SECONDS;
type Windows = Partial<Record<TimelineMode, WindowBounds>>;
type Pos = [number, number];

const PARK_PAST: Pos = [-900, 300];
const PARK_FUTURE: Pos = [1400, 300];
const FUT_PIT: Pos = [240, 540];
const FUT_E: Pos = [270, 80];
const FUT_LASERS: Pos = [270, 0];
const PAST_D: Pos = [230, 300];
const PAST_A: Pos = [290, 540];
const PAST_SEC = -getTimelineOffset(level5, 'past');

function win(mode: TimelineMode, [wx, wy]: Pos, focusedAt: number): WindowBounds {
  const cfg = level5.windows![mode]!;
  return {
    mode,
    viewportX: ANCHOR.x + wx,
    viewportY: ANCHOR.y + wy,
    width: cfg.width!,
    height: cfg.height!,
    focusedAt,
    aliveAt: focusedAt,
  };
}

function eventAt(snap: WorldSnapshot, type: WorldEvent['type'], id?: string): number | undefined {
  return snap.eventLog.find((e) => e.type === type && (id === undefined || e.entityId === id))?.at;
}

/** Scripted player: steps run in order; each returns the input for this tick and whether it is done. */
type Ctx = { snap: WorldSnapshot; state: PhysicsTransientState; mem: Record<string, unknown> };
type Step = (ctx: Ctx) => { input?: Partial<InputState>; done: boolean };

const until = (cond: (c: Ctx) => boolean): Step => (c) => ({ done: cond(c) });
const waitT = (t: number | ((c: Ctx) => number)): Step => (c) => ({
  done: c.snap.worldTime >= (typeof t === 'function' ? t(c) : t),
});
const walk = (x: number, tol = 3): Step => (c) => {
  const dx = x - c.snap.echo.x;
  if (Math.abs(dx) <= tol) return { done: true };
  return { input: dx > 0 ? { right: true } : { left: true }, done: false };
};
const jumpTo = (x: number): Step => (c) => {
  const e = c.snap.echo;
  if (!c.mem.air) {
    if (!e.grounded) return { done: false };
    c.mem.air = true;
    const dx = x - e.x;
    return { input: { jump: true, ...(dx > 3 ? { right: true } : dx < -3 ? { left: true } : {}) }, done: false };
  }
  if (e.grounded && e.vy === 0 && c.mem.left) {
    delete c.mem.air;
    delete c.mem.left;
    return { done: true };
  }
  if (!e.grounded) c.mem.left = true;
  const dx = x - e.x;
  return { input: Math.abs(dx) > 3 ? (dx > 0 ? { right: true } : { left: true }) : {}, done: false };
};
const climb = (topY: number): Step => (c) => {
  if (Math.abs(c.snap.echo.y + 40 - topY) < 0.5 && c.state.onLadderId) return { done: true };
  return { input: { jump: true }, done: false };
};
const interact = (): Step => (c) => {
  c.mem.taps = ((c.mem.taps as number) ?? 0) + 1;
  if ((c.mem.taps as number) > 2) {
    delete c.mem.taps;
    return { done: true };
  }
  return { input: (c.mem.taps as number) === 1 ? { interact: true } : {}, done: false };
};
const act = (fn: (c: Ctx) => void): Step => (c) => {
  fn(c);
  return { done: true };
};

interface RunResult {
  snap: WorldSnapshot;
  marks: Record<string, number>;
  deaths: Array<{ t: number; x: number; y: number }>;
  tutorials: Set<string>;
  stepIndex: number;
}

function run(
  steps: Step[],
  windowsOf: (c: Ctx) => Windows,
  opts: { maxSec?: number; stopOnDeath?: boolean; rng?: () => number } = {}
): RunResult {
  const state = createPhysicsState();
  const rng = opts.rng ?? (() => 0.4);
  const ctx: Ctx = { snap: createInitialSnapshot(level5, ANCHOR, rng), state, mem: {} };
  const marks: Record<string, number> = {};
  const deaths: RunResult['deaths'] = [];
  const tutorials = new Set<string>();
  ctx.mem.marks = marks;
  let si = 0;
  const maxTicks = Math.round((opts.maxSec ?? 70) / DT);
  for (let tick = 0; tick < maxTicks && !ctx.snap.levelCleared; tick++) {
    let input: InputState = { ...EMPTY_INPUT };
    while (si < steps.length) {
      const r = steps[si](ctx);
      if (r.input) input = { ...input, ...r.input };
      if (r.done) {
        si++;
        if (r.input) break;
        continue;
      }
      break;
    }
    const wasDead = ctx.snap.echo.dead;
    ctx.snap = stepPhysics(ctx.snap, level5, input, windowsOf(ctx), DT, state, resolveTimelineAt, rng);
    if (ctx.snap.activeTutorialId) tutorials.add(ctx.snap.activeTutorialId);
    if (ctx.snap.echo.dead && !wasDead) {
      deaths.push({ t: ctx.snap.worldTime, x: ctx.snap.echo.x, y: ctx.snap.echo.y });
      if (opts.stopOnDeath !== false) break;
    }
  }
  return { snap: ctx.snap, marks, deaths, tutorials, stepIndex: si };
}

const mark = (name: string): Step => act((c) => {
  (c.mem.marks as Record<string, number>)[name] = c.snap.worldTime;
});

function futureCopyRight(c: Ctx): number {
  const tl = c.snap.worldTime + getTimelineOffset(level5, 'future');
  const mp = evaluateWorld(level5, tl, c.snap.eventLog).movingPlatforms[0];
  return mp.x + mp.w;
}

const bayX = (slot: number) => level5.laserSequences![0].x + slot * 40 + 20 - 13;

/** Full route, with the window moves a player would make. */
function fullRoute(opts: { futureOverE?: boolean } = {}): { steps: Step[]; windowsOf: (c: Ctx) => Windows } {
  const futureOverE = opts.futureOverE !== false;
  const pos: { past: Pos; future: Pos } = { past: PARK_PAST, future: FUT_PIT };
  const move = (mode: 'past' | 'future', p: Pos): Step => act(() => { pos[mode] = p; });
  const latch = (c: Ctx) => eventAt(c.snap, 'PLATE_LATCHED', 'plate-e') ?? Infinity;
  const steps: Step[] = [
    waitT(0.3), walk(118), jumpTo(195), jumpUp(), mark('B'),
    // ride onto A's FUTURE copy, wait near its front, then run-jump to the ladder block
    rideToFront(34), until((c) => futureCopyRight(c) >= 400),
    runJump(), mark('landedRight'), walk(477), climb(400), mark('ladderTop'),
    walk(516), mark('flag'), until((c) => Math.abs(c.snap.echo.vx) < 1), jumpTo(436), walk(408), interact(), mark('picked'), walk(307), interact(), mark('dropped'), jumpUp(), mark('onBox'),
    move('future', futureOverE ? FUT_E : PARK_FUTURE),
    waitT((c) => (eventAt(c.snap, 'BOX_DROPPED') ?? 0) + PAST_SEC + 0.6), move('past', PAST_D),
    waitT((c) => (eventAt(c.snap, 'BOX_DROPPED') ?? 0) + PAST_SEC + 1.0),
    walk(264), jumpTo(185), walk(157), climb(190), mark('topF'),
    until((c) => !evaluateWorld(level5, c.snap.worldTime, c.snap.eventLog).plateLasers[0].lethal),
    walk(217), move('future', FUT_LASERS), walk(222),
    // safe bays come from the snapshot's random laserSequence (FUTURE shows them 2s early)
    waitT((c) => latch(c) + 0.45),
    (c) => walk(bayX(c.snap.laserSequence![0]))(c),
    waitT((c) => latch(c) + 2.6),
    (c) => walk(bayX(c.snap.laserSequence![1]))(c),
    waitT((c) => latch(c) + 4.2),
    walk(386), mark('switch9'),
    walk(157), until((c) => c.snap.echo.y > 208), mark('throughF'), move('past', PAST_A),
    until((c) => c.snap.echo.grounded), walk(57), until((c) => c.snap.echo.grounded && c.snap.echo.y + 40 === 610),
    mark('at11'),
    walk(118), jumpTo(190), walk(226), jumpTo(318), walk(382), jumpTo(472), walk(650),
  ];
  const windowsOf = (): Windows => ({
    present: win('present', [0, 0], 100),
    past: win('past', pos.past, 150),
    future: win('future', pos.future, 200),
  });
  return { steps, windowsOf };
}

function jumpUp(): Step {
  return (c) => {
    const e = c.snap.echo;
    if (!c.mem.upAir) {
      if (!e.grounded) return { done: false };
      c.mem.upAir = true;
      return { input: { jump: true }, done: false };
    }
    if (!e.grounded) c.mem.upLeft = true;
    if (e.grounded && c.mem.upLeft) {
      delete c.mem.upAir;
      delete c.mem.upLeft;
      return { done: true };
    }
    return { done: false };
  };
}

/** Walk right along A (PRESENT copy, then its FUTURE copy) until `gap` px short of the FUTURE copy's front. */
const rideToFront = (gap: number): Step => (c) =>
  futureCopyRight(c) - (c.snap.echo.x + 26) >= gap ? { input: { right: true }, done: false } : { done: true };

/** Run off the front of the FUTURE copy at full speed and jump at the edge. */
function runJump(): Step {
  return (c) => {
    const e = c.snap.echo;
    if (!c.mem.rjAir) {
      if (e.x + 26 >= futureCopyRight(c) - 3 && e.grounded) {
        c.mem.rjAir = true;
        return { input: { right: true, jump: true }, done: false };
      }
      return { input: { right: true }, done: false };
    }
    if (!e.grounded) c.mem.rjLeft = true;
    if (e.grounded && c.mem.rjLeft) {
      delete c.mem.rjAir;
      delete c.mem.rjLeft;
      return { done: true };
    }
    return { input: e.x < 458 ? { right: true } : {}, done: false };
  };
}

describe('Level 5: Balloon Lift', () => {
  test('is registered after Level 4 with PAST -10s and FUTURE +2s', () => {
    assert.equal(LEVELS.at(-1)?.id, 'level-5');
    assert.equal(getLevelById('level-5').id, 'level-5');
    assert.equal(getTimelineOffset(level5, 'past'), -10);
    assert.equal(getTimelineOffset(level5, 'future'), 2);
  });

  test('E and F map to interact without changing the core actions', () => {
    assert.deepEqual(codesToInputState(new Set(['KeyE'])), { ...EMPTY_INPUT, interact: true });
    assert.deepEqual(codesToInputState(new Set(['KeyF'])), { ...EMPTY_INPUT, interact: true });
    assert.deepEqual(codesToInputState(new Set(['KeyW'])), { ...EMPTY_INPUT, jump: true });
  });

  test('full playthrough with all three windows clears the level', () => {
    const { steps, windowsOf } = fullRoute();
    const res = run(steps, windowsOf);
    const { snap, marks } = res;
    assert.deepEqual(res.deaths, [], `Echo died: ${JSON.stringify(res.deaths)}`);
    assert.equal(
      snap.levelCleared,
      true,
      `not cleared at step ${res.stepIndex}, t=${snap.worldTime.toFixed(2)} echo=(${snap.echo.x.toFixed(1)},${snap.echo.y.toFixed(1)}) ` +
        `events=${JSON.stringify(snap.eventLog.map((e) => [e.type, e.entityId, +e.at.toFixed(2)]))} marks ${JSON.stringify(marks)}`
    );

    const B = eventAt(snap, 'SWITCH_HIT', 'sw-b')!;
    const rel = eventAt(snap, 'BOX_RELEASED')!;
    const latch = eventAt(snap, 'PLATE_LATCHED', 'plate-e')!;
    const drop = eventAt(snap, 'BOX_DROPPED')!;
    // Floor 1: up ladder 5 before it crumbles (5s after B)
    assert.ok(marks.ladderTop < B + 5, `ladder top ${marks.ladderTop - B}s after B`);
    // SAVE only when Echo touches the flag, not on reaching floor 2
    const saved = eventAt(snap, 'CHECKPOINT_REACHED', 'save')!;
    assert.ok(saved > marks.ladderTop + 0.1, `saved ${saved - marks.ladderTop}s after the ladder top`);
    // Floor 2: box held on D >= 10s, laser I off 2s after release thanks to FUTURE
    assert.ok(rel - drop >= PAST_SEC, `held ${rel - drop}s`);
    assert.ok(Math.abs(latch - rel - 2) < 0.05, `latched at rel+${latch - rel}`);
    // Return: through F before PAST's 10s run out
    assert.ok(marks.throughF < rel + PAST_SEC, `through F at rel+${marks.throughF - rel}`);
    for (const id of ['l5-tut-1', 'l5-tut-2', 'l5-tut-3', 'l5-tut-4', 'l5-tut-5', 'l5-tut-6', 'l5-tut-7', 'l5-tut-8', 'l5-tut-9']) {
      assert.ok(res.tutorials.has(id), `tutorial ${id} never shown`);
    }
    console.log(
      `  L5 route: ladder +${(marks.ladderTop - B).toFixed(2)}s of 5, hold ${(rel - drop).toFixed(2)}s, ` +
        `latch rel+${(latch - rel).toFixed(2)}, switch 9 rel+${(marks.switch9 - rel).toFixed(2)}, ` +
        `through F rel+${(marks.throughF - rel).toFixed(2)} of ${PAST_SEC}, cleared rel+${(snap.worldTime - rel).toFixed(2)}`
    );
  });

  test('without FUTURE over plate E, laser I goes off 2s later and gate F has shut before Echo is back', () => {
    const { steps, windowsOf } = fullRoute({ futureOverE: false });
    const res = run(steps, windowsOf, { maxSec: 45 });
    const rel = eventAt(res.snap, 'BOX_RELEASED')!;
    const latch = eventAt(res.snap, 'PLATE_LATCHED', 'plate-e')!;
    assert.ok(Math.abs(latch - rel - 4) < 0.05, `latched at rel+${latch - rel}`);
    assert.ok(res.marks.switch9 !== undefined, 'still reaches switch 9');
    assert.equal(res.marks.throughF, undefined, 'should be stuck above the closed hatch');
    assert.equal(res.snap.levelCleared, false);
    assert.ok(res.snap.echo.y + 40 <= 190.5, `Echo stands on hatch F (y ${res.snap.echo.y})`);
  });

  test('without FUTURE on floor 1, riding A in PRESENT reaches ladder 5 after it has crumbled', () => {
    const steps: Step[] = [
      waitT(0.3), walk(118), jumpTo(195), jumpUp(),
      (c) => {
        // ride the PRESENT copy to its front edge, then wait for it to arrive
        const mp = evaluateWorld(level5, c.snap.worldTime, c.snap.eventLog).movingPlatforms[0];
        return c.snap.echo.x + 26 < mp.x + mp.w - 3 ? { input: { right: true }, done: false } : { done: true };
      },
      until((c) => evaluateWorld(level5, c.snap.worldTime, c.snap.eventLog).movingPlatforms[0].x >= 305),
      jumpTo(472), mark('landedRight'),
    ];
    const res = run(steps, () => ({
      present: win('present', [0, 0], 100),
      past: win('past', PARK_PAST, 150),
      future: win('future', PARK_FUTURE, 200),
    }), { maxSec: 15 });
    assert.deepEqual(res.deaths, []);
    assert.ok(res.marks.landedRight !== undefined, 'never reached the right block');
    const up = getActiveLadders(level5, res.marks.landedRight, res.snap.eventLog).map((l) => l.id);
    assert.equal(up.includes('ladder-5'), false, 'ladder 5 should be gone');
  });

  test('gate F follows plate D: open while the box sits on D, held 10s more only by PAST over D', () => {
    const events: WorldEvent[] = [
      { type: 'BOX_PICKED', entityId: 'box', at: 1 },
      { type: 'BOX_DROPPED', entityId: 'box', at: 2 },
      { type: 'BOX_RELEASED', entityId: 'box', at: 13 },
    ];
    const hatchF = (t: number, pastAt: Pos | null) => {
      const windows: Windows = { present: win('present', [0, 0], 100) };
      if (pastAt) windows.past = win('past', pastAt, 150);
      const worlds = {
        past: evaluateWorld(level5, t - PAST_SEC, events),
        present: evaluateWorld(level5, t, events),
        future: evaluateWorld(level5, t + 2, events),
      };
      const ownerAt = (x: number, y: number) => resolveTimelineAt(ANCHOR.x + x, ANCHOR.y + y, windows);
      return resolveMechanisms(level5, t, events, worlds, ownerAt).hatchOpen['hatch-f'];
    };
    assert.equal(hatchF(5, null), true, 'box on D in PRESENT');
    assert.equal(hatchF(13.5, null), false, 'released, no PAST: shut at once');
    assert.equal(hatchF(13.5, PAST_D), true, 'PAST over D still shows the box');
    assert.equal(hatchF(22.9, PAST_D), true);
    assert.equal(hatchF(23.1, PAST_D), false, 'PAST runs out 10s after release');
    assert.equal(hatchF(8, PAST_D), false, 'PAST over D too early: box not there 10s ago');
  });

  test('laser I latches off when FUTURE sees the box reach E, and stays off after FUTURE leaves', () => {
    const rel = 13;
    const base: WorldEvent[] = [
      { type: 'BOX_PICKED', entityId: 'box', at: 1 },
      { type: 'BOX_DROPPED', entityId: 'box', at: 2 },
      { type: 'BOX_RELEASED', entityId: 'box', at: rel },
    ];
    const latchTime = (futurePos: Pos) => {
      const state = createPhysicsState();
      let snap: WorldSnapshot = {
        ...createInitialSnapshot(level5, ANCHOR, () => 0.4),
        worldTime: rel,
        eventLog: base.slice(),
        echo: { x: 600, y: 360, vx: 0, vy: 0, facing: 1, grounded: true, dead: false },
      };
      const windows = { present: win('present', [0, 0], 100), future: win('future', futurePos, 200) };
      for (let i = 0; i < 6 / DT && eventAt(snap, 'PLATE_LATCHED') === undefined; i++) {
        snap = stepPhysics(snap, level5, EMPTY_INPUT, windows, DT, state, resolveTimelineAt);
      }
      return { latch: eventAt(snap, 'PLATE_LATCHED')!, snap };
    };
    const withFuture = latchTime(FUT_E);
    const without = latchTime(PARK_FUTURE);
    assert.ok(Math.abs(withFuture.latch - (rel + 2)) < 0.05, `with FUTURE: rel+${withFuture.latch - rel}`);
    assert.ok(Math.abs(without.latch - (rel + 4)) < 0.05, `without: rel+${without.latch - rel}`);
    // Latched: still off at rel+2.5 even though the PRESENT box only reaches E at rel+4
    const w = evaluateWorld(level5, rel + 2.5, withFuture.snap.eventLog);
    assert.equal(w.plateLasers[0].lethal, false);
    // Lasers H start at the latch and wait (all on) before it
    assert.equal(evaluateWorld(level5, rel + 1, base).laserSequences[0].phase, 'idle');
    assert.equal(w.laserSequences[0].phase, 'move');
  });

  test('switch 9 opens the portal, turns lasers H off, shuts gate C and sends A back', () => {
    const events: WorldEvent[] = [
      { type: 'SWITCH_HIT', entityId: 'sw-b', at: 2 },
      { type: 'PLATE_LATCHED', entityId: 'plate-e', at: 20 },
      { type: 'SWITCH_HIT', entityId: 'sw-9', at: 25 },
    ];
    const at = (t: number) => {
      const worlds = { present: evaluateWorld(level5, t, events) };
      return { worlds, mech: resolveMechanisms(level5, t, events, worlds, () => 'present') };
    };
    assert.equal(at(24).mech.portalOpen, false);
    assert.equal(at(24).mech.hatchOpen['hatch-c'], true);
    assert.equal(at(25.1).mech.portalOpen, true);
    assert.equal(at(25.1).mech.hatchOpen['hatch-c'], false);
    assert.equal(at(25.1).worlds.present.laserSequences[0].phase, 'off');
    assert.equal(at(24).worlds.present.movingPlatforms[0].x, 310);
    assert.equal(at(28).worlds.present.movingPlatforms[0].x, 155);
    // 10s back in PAST, A is still at the far side
    assert.equal(evaluateWorld(level5, 28 - PAST_SEC, events).movingPlatforms[0].x, 310);
  });

  test('dying after SAVE (spikes left of D) respawns at the flag: box and floor 2-3 reset, A stays across', () => {
    const steps: Step[] = [
      waitT(0.3), walk(118), jumpTo(195), jumpUp(),
      rideToFront(34), until((c) => futureCopyRight(c) >= 400),
      runJump(), walk(477), climb(400), walk(516), until((c) => Math.abs(c.snap.echo.vx) < 1), jumpTo(436), walk(408), interact(), mark('picked'),
      // carry the box left into the spikes left of plate D (the floor-2 reset)
      (c) => (c.snap.echo.dead ? { done: true } : { input: { left: true }, done: false }),
    ];
    const res = run(steps, () => ({
      present: win('present', [0, 0], 100),
      past: win('past', PARK_PAST, 150),
      future: win('future', FUT_PIT, 200),
    }), { maxSec: 30, stopOnDeath: false });
    assert.equal(res.deaths.length >= 1, true, 'Echo should have died on the spikes left of D');
    assert.ok(res.deaths[0].x > 200 && res.deaths[0].x < 260 && res.deaths[0].y < 400, `died at ${JSON.stringify(res.deaths[0])}`);
    // keep stepping until respawned
    const snap = res.snap;
    assert.equal(snap.echo.dead, false);
    assert.deepEqual(
      snap.eventLog.map((e) => e.entityId).sort(),
      ['save', 'sw-b'],
      'only the switch-B and SAVE events survive'
    );
    assert.ok(Math.abs(snap.echo.x - level5.checkpoint!.spawn.x) < 30, `respawned at x ${snap.echo.x}`);
    assert.ok(snap.worldTime > res.deaths[0].t, 'clock keeps running');
    assert.equal(evaluateWorld(level5, snap.worldTime, snap.eventLog).box?.state, 'pedestal');
    assert.equal(evaluateWorld(level5, snap.worldTime, snap.eventLog).movingPlatforms[0].x, 310);
  });

  test('SAVE needs the flag: reaching floor 2 without touching it and dying restarts the level', () => {
    const steps: Step[] = [
      waitT(0.3), walk(118), jumpTo(195), jumpUp(),
      rideToFront(34), until((c) => futureCopyRight(c) >= 400),
      runJump(), walk(477), climb(400), mark('ladderTop'),
      // skip the flag: walk straight left into the spikes left of D
      (c) => (c.snap.echo.dead ? { done: true } : { input: { left: true }, done: false }),
    ];
    const res = run(steps, () => ({
      present: win('present', [0, 0], 100),
      past: win('past', PARK_PAST, 150),
      future: win('future', FUT_PIT, 200),
    }), { maxSec: 20, stopOnDeath: false });
    assert.ok(res.marks.ladderTop !== undefined, 'reached floor 2');
    assert.equal(res.deaths.length >= 1, true);
    assert.equal(res.snap.eventLog.length, 0, 'full restart: no events survive');
    assert.equal(res.snap.echo.x, level5.spawn.x);
    assert.ok(res.snap.worldTime < 15, 'clock restarted from 0');
  });

  test('a closed hatch blocks the ladder: no climbing through F without the box on D', () => {
    const state = createPhysicsState();
    let snap: WorldSnapshot = {
      ...createInitialSnapshot(level5, ANCHOR, () => 0.4),
      worldTime: 20,
      eventLog: [
        { type: 'SWITCH_HIT', entityId: 'sw-b', at: 2 },
        { type: 'CHECKPOINT_REACHED', entityId: 'save', at: 7 },
      ],
      echo: { x: 157, y: 360, vx: 0, vy: 0, facing: -1, grounded: true, dead: false },
    };
    const windows = { present: win('present', [0, 0], 100) };
    for (let i = 0; i < 2 / DT; i++) {
      snap = stepPhysics(snap, level5, { ...EMPTY_INPUT, jump: true }, windows, DT, state, resolveTimelineAt);
    }
    assert.ok(snap.echo.y >= 208 - 0.5, `Echo's head stops under the hatch (y ${snap.echo.y})`);
  });
});
