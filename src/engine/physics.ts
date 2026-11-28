/**
 * [Person 2 — feat/engine]
 * Fixed-timestep Echo physics, overlap-aware collision queries,
 * eventLog mutations, hazard respawn, portal detection, and tutorial progression.
 */

import {
  getTimelineOffset,
  isWindowEnabled,
  LevelConfig,
  Rect,
  TimelineMode,
  TutorialTrigger,
  WorldEvent,
} from '../shared/types';
import { FutureCooldownStatus, InputState, WindowBounds, WorldSnapshot } from '../shared/protocol';
import { resolveTimelineAt } from '../sync/overlap';
import { ECHO_HEIGHT, ECHO_WIDTH, PHYSICS } from './constants';
import { EvaluatedWorld, evaluateWorld, findObservableQuantumPair } from './timeline';

export interface PhysicsTransientState {
  coyoteTimer: number;
  jumpBufferTimer: number;
  prevJumpInput: boolean;
  prevRestartInput: boolean;
  respawnTimer: number;
  hasSeenBridgeCrumble: boolean;
  hasCrossedPit: boolean;
  ridingPlatform: boolean;
  justRespawned: boolean;
  futureBlackoutAt: number | null;
  futureCooldownUntil: number;
  lastObservedZoneId: string | null;
  reachedMidPad: boolean;
}

export function createPhysicsState(): PhysicsTransientState {
  return {
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    prevJumpInput: false,
    prevRestartInput: false,
    respawnTimer: 0,
    hasSeenBridgeCrumble: false,
    hasCrossedPit: false,
    ridingPlatform: false,
    justRespawned: false,
    futureBlackoutAt: null,
    futureCooldownUntil: 0,
    lastObservedZoneId: null,
    reachedMidPad: false,
  };
}

const transientStatesByLevel = new Map<string, PhysicsTransientState>();

function getOrCreateTransientState(
  level: LevelConfig,
  snapshot: WorldSnapshot
): PhysicsTransientState {
  let state = transientStatesByLevel.get(level.id);
  const isFreshStart =
    snapshot.worldTime === 0 &&
    snapshot.eventLog.length === 0 &&
    !snapshot.echo.dead &&
    !snapshot.levelCleared &&
    Math.abs(snapshot.echo.x - level.spawn.x) < 0.01 &&
    Math.abs(snapshot.echo.y - level.spawn.y) < 0.01;

  if (!state) {
    state = createPhysicsState();
    transientStatesByLevel.set(level.id, state);
  } else if (isFreshStart) {
    if (state.justRespawned) {
      state.justRespawned = false;
    } else {
      // Preserve input edge-detection history across resets so holding R/Space doesn't retrigger.
      const { prevJumpInput, prevRestartInput } = state;
      state = createPhysicsState();
      state.prevJumpInput = prevJumpInput;
      state.prevRestartInput = prevRestartInput;
      transientStatesByLevel.set(level.id, state);
    }
  }
  return state;
}

function buildFutureStatus(
  level: LevelConfig,
  state: PhysicsTransientState,
  worldTime: number
): FutureCooldownStatus | undefined {
  const cooldownTotalSec = level.windows?.future?.cooldownSec;
  if (!cooldownTotalSec || cooldownTotalSec <= 0) return undefined;
  const coolingDown = state.futureCooldownUntil > worldTime;
  return {
    coolingDown,
    remainingSec: coolingDown ? Math.max(0, state.futureCooldownUntil - worldTime) : 0,
    cooldownTotalSec,
    observedZoneId: state.lastObservedZoneId ?? undefined,
  };
}

function filterEffectiveWindows(
  level: LevelConfig,
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  state: PhysicsTransientState,
  worldTime: number
): Partial<Record<TimelineMode, WindowBounds>> {
  const filtered: Partial<Record<TimelineMode, WindowBounds>> = {};
  for (const mode of ['past', 'present', 'future'] as const) {
    const win = windows[mode];
    if (!win) continue;
    if (!isWindowEnabled(level, mode)) continue;
    if (mode === 'future' && state.futureCooldownUntil > worldTime) continue;
    filtered[mode] = win;
  }
  return filtered;
}

export function createInitialSnapshot(
  level: LevelConfig,
  worldAnchor: { x: number; y: number }
): WorldSnapshot {
  const startTut = level.tutorialSteps?.find((s) => s.trigger === 'START') ?? level.tutorialSteps?.[0];
  const cooldownTotalSec = level.windows?.future?.cooldownSec;
  return {
    levelId: level.id,
    worldTime: 0,
    echo: {
      x: level.spawn.x,
      y: level.spawn.y,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: false,
      dead: false,
    },
    eventLog: [],
    activeTutorialId: startTut ? startTut.id : null,
    levelCleared: false,
    worldAnchor: { ...worldAnchor },
    futureStatus:
      cooldownTotalSec && cooldownTotalSec > 0
        ? { coolingDown: false, remainingSec: 0, cooldownTotalSec }
        : undefined,
  };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

function ownerAtWorldPoint(
  wx: number,
  wy: number,
  worldAnchor: { x: number; y: number },
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  resolveTimeline: typeof resolveTimelineAt
): TimelineMode {
  return resolveTimeline(worldAnchor.x + wx, worldAnchor.y + wy, windows);
}

function isTimelineOverRect(
  mode: TimelineMode,
  rect: Rect,
  worldAnchor: { x: number; y: number },
  windows: Partial<Record<TimelineMode, WindowBounds>>
): boolean {
  const win = windows[mode];
  if (!win) return false;
  const rx = worldAnchor.x + rect.x;
  const ry = worldAnchor.y + rect.y;
  return (
    win.viewportX < rx + rect.w &&
    win.viewportX + win.width > rx &&
    win.viewportY < ry + rect.h &&
    win.viewportY + win.height > ry
  );
}

function resolveActiveTutorialId(
  level: LevelConfig,
  snapshot: WorldSnapshot,
  state: PhysicsTransientState,
  windows: Partial<Record<TimelineMode, WindowBounds>>
): string | null {
  const steps = level.tutorialSteps;
  if (!steps || steps.length === 0) return null;

  const byTrigger = new Map<TutorialTrigger, string>();
  for (const step of steps) {
    if (!byTrigger.has(step.trigger)) {
      byTrigger.set(step.trigger, step.id);
    }
  }

  if (snapshot.levelCleared && byTrigger.has('LEVEL_COMPLETE')) {
    return byTrigger.get('LEVEL_COMPLETE')!;
  }

  if ((level.quantumZones?.length ?? 0) > 0) {
    const obsZ1 = snapshot.eventLog.some((e) => e.type === 'PAIR_OBSERVED' && e.entityId === 'z1');
    const obsZ2 = snapshot.eventLog.some((e) => e.type === 'PAIR_OBSERVED' && e.entityId === 'z2');
    if (obsZ2 && byTrigger.has('FUTURE_OBSERVED_Z2')) {
      return byTrigger.get('FUTURE_OBSERVED_Z2')!;
    }
    if (state.reachedMidPad && byTrigger.has('REACHED_MID_PAD')) {
      return byTrigger.get('REACHED_MID_PAD')!;
    }
    if (obsZ1 && state.futureCooldownUntil > snapshot.worldTime && byTrigger.has('FUTURE_COOLDOWN_Z1')) {
      return byTrigger.get('FUTURE_COOLDOWN_Z1')!;
    }
    if (obsZ1 && byTrigger.has('FUTURE_OBSERVED_Z1')) {
      return byTrigger.get('FUTURE_OBSERVED_Z1')!;
    }
  }

  const leverPulled = snapshot.eventLog.some((e) => e.type === 'LEVER_PULLED');
  const futureOverGate = level.gates.some((gate) =>
    isTimelineOverRect('future', gate, snapshot.worldAnchor, windows)
  );
  const laserSyncedByLens =
    level.lasers.length >= 2 &&
    level.lasers.some((laser) =>
      isTimelineOverRect(
        'future',
        { x: laser.x - 10, y: laser.y, w: 20, h: laser.height },
        snapshot.worldAnchor,
        windows
      )
    );

  if (state.hasCrossedPit && (futureOverGate || laserSyncedByLens) && byTrigger.has('FUTURE_OVER_GATE')) {
    return byTrigger.get('FUTURE_OVER_GATE')!;
  }

  if (leverPulled) {
    if (byTrigger.has('LEVER_PULLED')) {
      return byTrigger.get('LEVER_PULLED')!;
    }
  }

  if (state.hasCrossedPit && byTrigger.has('CROSSED_PIT')) {
    return byTrigger.get('CROSSED_PIT')!;
  }

  if (state.ridingPlatform && byTrigger.has('ON_MOVING_PLATFORM')) {
    return byTrigger.get('ON_MOVING_PLATFORM')!;
  }

  const firstMover = level.movingPlatforms?.[0];
  const pastOverDock = firstMover
    ? isTimelineOverRect(
        'past',
        { x: firstMover.x1, y: firstMover.y1, w: firstMover.w, h: firstMover.h },
        snapshot.worldAnchor,
        windows
      )
    : false;
  if (pastOverDock && byTrigger.has('PAST_OVER_DOCK')) {
    return byTrigger.get('PAST_OVER_DOCK')!;
  }

  const firstBridge = level.brittleBridges[0];
  const pastOverPit = firstBridge
    ? isTimelineOverRect('past', firstBridge, snapshot.worldAnchor, windows)
    : false;
  if (state.hasSeenBridgeCrumble && pastOverPit && byTrigger.has('PAST_OVER_PIT')) {
    return byTrigger.get('PAST_OVER_PIT')!;
  }

  if (state.hasSeenBridgeCrumble && byTrigger.has('BRIDGE_CRUMBLED')) {
    return byTrigger.get('BRIDGE_CRUMBLED')!;
  }

  return byTrigger.get('START') ?? steps[0].id;
}

function evaluateAllTimelines(
  level: LevelConfig,
  worldTime: number,
  eventLog: WorldEvent[]
): Record<TimelineMode, EvaluatedWorld> {
  return {
    past: evaluateWorld(level, worldTime + getTimelineOffset(level, 'past'), eventLog, {
      worldTime,
    }),
    present: evaluateWorld(level, worldTime + getTimelineOffset(level, 'present'), eventLog, {
      worldTime,
    }),
    future: evaluateWorld(level, worldTime + getTimelineOffset(level, 'future'), eventLog, {
      isFutureView: true,
      worldTime,
    }),
  };
}

function collectSolidGatesForSpan(
  level: LevelConfig,
  worlds: Record<TimelineMode, EvaluatedWorld>,
  yTop: number,
  yBottom: number,
  worldAnchor: { x: number; y: number },
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  resolveTimeline: typeof resolveTimelineAt
): Rect[] {
  const solids: Rect[] = [];
  for (let i = 0; i < level.gates.length; i++) {
    const gate = level.gates[i];
    if (yBottom <= gate.y || yTop >= gate.y + gate.h) continue;
    const sampleY = clamp((yTop + yBottom) / 2, gate.y + 1, gate.y + gate.h - 1);
    const owner = ownerAtWorldPoint(
      gate.x + gate.w / 2,
      sampleY,
      worldAnchor,
      windows,
      resolveTimeline
    );
    if (worlds[owner].gates[i].solid) {
      solids.push(gate);
    }
  }
  return solids;
}

function findSupportingBridgeIds(
  level: LevelConfig,
  worlds: Record<TimelineMode, EvaluatedWorld>,
  echoX: number,
  prevBottom: number,
  nextBottom: number,
  worldAnchor: { x: number; y: number },
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  resolveTimeline: typeof resolveTimelineAt
): { supportTopY: number | null; touchedBridgeIds: string[] } {
  let supportTopY: number | null = null;
  const touchedBridgeIds: string[] = [];

  for (let i = 0; i < level.brittleBridges.length; i++) {
    const bridge = level.brittleBridges[i];
    if (echoX + ECHO_WIDTH <= bridge.x || echoX >= bridge.x + bridge.w) continue;
    if (prevBottom > bridge.y + 6 || nextBottom < bridge.y) continue;

    const overlapLeft = Math.max(echoX + 2, bridge.x + 1);
    const overlapRight = Math.min(echoX + ECHO_WIDTH - 2, bridge.x + bridge.w - 1);
    const sampleXs =
      overlapLeft <= overlapRight
        ? [overlapLeft, (overlapLeft + overlapRight) / 2, overlapRight]
        : [clamp(echoX + ECHO_WIDTH / 2, bridge.x + 1, bridge.x + bridge.w - 1)];

    const isSolidUnderEcho = sampleXs.some((sx) => {
      const owner = ownerAtWorldPoint(sx, bridge.y + 2, worldAnchor, windows, resolveTimeline);
      return worlds[owner].bridges[i].solid;
    });

    if (isSolidUnderEcho) {
      if (supportTopY === null || bridge.y < supportTopY) {
        supportTopY = bridge.y;
      }
      touchedBridgeIds.push(bridge.id);
    }
  }

  return { supportTopY, touchedBridgeIds };
}

interface SupportingMover {
  index: number;
  owner: TimelineMode;
  topY: number;
}

function findSupportingMovingPlatform(
  level: LevelConfig,
  worlds: Record<TimelineMode, EvaluatedWorld>,
  echoX: number,
  prevBottom: number,
  nextBottom: number,
  worldAnchor: { x: number; y: number },
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  resolveTimeline: typeof resolveTimelineAt
): SupportingMover | null {
  const configs = level.movingPlatforms ?? [];
  if (configs.length === 0) return null;

  let best: SupportingMover | null = null;
  const timelines: readonly TimelineMode[] = ['past', 'present', 'future'];

  for (let i = 0; i < configs.length; i++) {
    for (const tl of timelines) {
      const mp = worlds[tl].movingPlatforms[i];
      if (!mp) continue;
      if (echoX + ECHO_WIDTH <= mp.x || echoX >= mp.x + mp.w) continue;
      if (prevBottom > mp.y + 8 || nextBottom < mp.y) continue;

      const overlapLeft = Math.max(echoX + 2, mp.x + 1);
      const overlapRight = Math.min(echoX + ECHO_WIDTH - 2, mp.x + mp.w - 1);
      const sampleXs =
        overlapLeft <= overlapRight
          ? [overlapLeft, (overlapLeft + overlapRight) / 2, overlapRight]
          : [clamp(echoX + ECHO_WIDTH / 2, mp.x + 1, mp.x + mp.w - 1)];

      const isOwnedByTimeline = sampleXs.some(
        (sx) => ownerAtWorldPoint(sx, mp.y + 2, worldAnchor, windows, resolveTimeline) === tl
      );
      if (!isOwnedByTimeline) continue;

      if (!best || mp.y < best.topY) {
        best = { index: i, owner: tl, topY: mp.y };
      }
    }
  }

  return best;
}

function stepFixedTick(
  snapshot: WorldSnapshot,
  level: LevelConfig,
  input: InputState,
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  dt: number,
  state: PhysicsTransientState,
  resolveTimeline: typeof resolveTimelineAt,
  rng: () => number
): WorldSnapshot {
  const jumpPressed = input.jump && !state.prevJumpInput;
  const restartPressed = input.restart && !state.prevRestartInput;
  state.prevJumpInput = input.jump;
  state.prevRestartInput = input.restart;

  if (restartPressed) {
    state.coyoteTimer = 0;
    state.jumpBufferTimer = 0;
    state.respawnTimer = 0;
    state.hasSeenBridgeCrumble = false;
    state.hasCrossedPit = false;
    state.ridingPlatform = false;
    state.justRespawned = false;
    state.futureBlackoutAt = null;
    state.futureCooldownUntil = 0;
    state.lastObservedZoneId = null;
    state.reachedMidPad = false;
    return createInitialSnapshot(level, snapshot.worldAnchor);
  }

  if (snapshot.levelCleared) {
    const activeWins = filterEffectiveWindows(level, windows, state, snapshot.worldTime);
    return {
      ...snapshot,
      activeTutorialId: resolveActiveTutorialId(level, snapshot, state, activeWins),
      futureStatus: buildFutureStatus(level, state, snapshot.worldTime),
    };
  }

  const nextWorldTime = snapshot.worldTime + dt;
  let eventLog = snapshot.eventLog.slice();

  // Handle death respawn countdown
  if (snapshot.echo.dead) {
    state.respawnTimer -= dt;
    if (state.respawnTimer <= 0) {
      state.coyoteTimer = 0;
      state.jumpBufferTimer = 0;
      state.respawnTimer = 0;
      state.hasCrossedPit = false;
      state.ridingPlatform = false;
      state.justRespawned = true;
      state.futureBlackoutAt = null;
      state.futureCooldownUntil = 0;
      state.lastObservedZoneId = null;
      state.reachedMidPad = false;
      const respawned: WorldSnapshot = {
        ...snapshot,
        worldTime: 0,
        echo: {
          x: level.spawn.x,
          y: level.spawn.y,
          vx: 0,
          vy: 0,
          facing: 1,
          grounded: false,
          dead: false,
        },
        eventLog: [],
        futureStatus: buildFutureStatus(level, state, 0),
      };
      const respawnWins = filterEffectiveWindows(level, windows, state, 0);
      respawned.activeTutorialId = resolveActiveTutorialId(level, respawned, state, respawnWins);
      return respawned;
    }

    const activeWins = filterEffectiveWindows(level, windows, state, nextWorldTime);
    const waiting: WorldSnapshot = {
      ...snapshot,
      worldTime: nextWorldTime,
      activeTutorialId: resolveActiveTutorialId(level, snapshot, state, activeWins),
      futureStatus: buildFutureStatus(level, state, nextWorldTime),
    };
    return waiting;
  }

  // Quantum FUTURE observation & cooldown lifecycle (Level 3)
  if ((level.quantumZones?.length ?? 0) > 0 && isWindowEnabled(level, 'future')) {
    if (state.futureBlackoutAt !== null && nextWorldTime >= state.futureBlackoutAt) {
      const cooldownSec = level.windows?.future?.cooldownSec ?? 4.0;
      state.futureBlackoutAt = null;
      state.futureCooldownUntil = nextWorldTime + cooldownSec;
    } else if (
      state.futureBlackoutAt === null &&
      state.futureCooldownUntil <= nextWorldTime &&
      windows.future
    ) {
      const futureLocalT = nextWorldTime + getTimelineOffset(level, 'future');
      for (const zone of level.quantumZones!) {
        if (!isTimelineOverRect('future', zone, snapshot.worldAnchor, windows)) continue;
        const observable = findObservableQuantumPair(zone, futureLocalT, eventLog);
        if (!observable) continue;
        const outcome: 'a' | 'b' = rng() < 0.5 ? 'a' : 'b';
        eventLog.push({
          type: 'PAIR_OBSERVED',
          entityId: zone.id,
          cycleIndex: observable.cycleIndex,
          outcome,
          at: nextWorldTime,
        });
        const postObserveSec = level.windows?.future?.postObserveSec ?? 1.0;
        state.futureBlackoutAt = nextWorldTime + postObserveSec;
        state.lastObservedZoneId = zone.id;
        break;
      }
    }
  }

  const effectiveWindows = filterEffectiveWindows(level, windows, state, nextWorldTime);

  // Prune stale bridge crumble event only if Echo backed off to left side and Past finished crumbling
  eventLog = eventLog.filter((evt) => {
    if (evt.type !== 'BRIDGE_TOUCHED') return true;
    const bridge = level.brittleBridges.find((b) => b.id === evt.entityId);
    if (!bridge) return true;
    const expiredPastGrace =
      nextWorldTime >=
      evt.at +
        bridge.crumbleDelay +
        Math.abs(getTimelineOffset(level, 'past')) +
        PHYSICS.BRIDGE_AUTO_REFORM_AFTER_PAST_SEC;
    const echoStillLeft = snapshot.echo.x + ECHO_WIDTH < bridge.x && !state.hasCrossedPit;
    return !(expiredPastGrace && echoStillLeft);
  });

  const prevWorlds = evaluateAllTimelines(level, snapshot.worldTime, eventLog);
  const worlds = evaluateAllTimelines(level, nextWorldTime, eventLog);

  // Track if Echo has seen a bridge crumble in Present
  if (worlds.present.bridges.some((b) => b.state === 'crumbled')) {
    state.hasSeenBridgeCrumble = true;
  }

  // Carry Echo along whichever timeline-owned moving platform supports them at tick start
  let carryDx = 0;
  let carryDy = 0;
  if (snapshot.echo.grounded && (level.movingPlatforms?.length ?? 0) > 0) {
    const restBottom = snapshot.echo.y + ECHO_HEIGHT;
    const carrying = findSupportingMovingPlatform(
      level,
      prevWorlds,
      snapshot.echo.x,
      restBottom - 2,
      restBottom + 2,
      snapshot.worldAnchor,
      effectiveWindows,
      resolveTimeline
    );
    if (carrying) {
      const prevMp = prevWorlds[carrying.owner].movingPlatforms[carrying.index];
      const nextMp = worlds[carrying.owner].movingPlatforms[carrying.index];
      carryDx = nextMp.x - prevMp.x;
      carryDy = nextMp.y - prevMp.y;
    }
  }

  // Timers
  state.coyoteTimer = snapshot.echo.grounded ? PHYSICS.COYOTE_TIME : Math.max(0, state.coyoteTimer - dt);
  state.jumpBufferTimer = jumpPressed
    ? PHYSICS.JUMP_BUFFER
    : Math.max(0, state.jumpBufferTimer - dt);

  const echo = { ...snapshot.echo };

  // Horizontal velocity
  const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (moveDir !== 0) {
    echo.facing = moveDir as 1 | -1;
  }
  const targetVx = moveDir * PHYSICS.MOVE_SPEED;
  const accel = echo.grounded ? PHYSICS.GROUND_ACCEL : PHYSICS.AIR_ACCEL;
  echo.vx = moveToward(echo.vx, targetVx, accel * dt);

  // Jump (coyote + buffered)
  if (state.jumpBufferTimer > 0 && state.coyoteTimer > 0) {
    echo.vy = PHYSICS.JUMP_VELOCITY;
    echo.grounded = false;
    state.coyoteTimer = 0;
    state.jumpBufferTimer = 0;
  }

  // Gravity
  echo.vy = Math.min(PHYSICS.MAX_FALL_SPEED, echo.vy + PHYSICS.GRAVITY * dt);

  // --- Axis-separated AABB resolution: X first ---
  const stepX = carryDx + echo.vx * dt;
  let nextX = clamp(echo.x + stepX, 0, level.worldWidth - ECHO_WIDTH);
  const baseY = echo.y + carryDy;
  const xSolids: Rect[] = [
    ...level.platforms,
    ...collectSolidGatesForSpan(
      level,
      worlds,
      baseY + 1,
      baseY + ECHO_HEIGHT - 1,
      snapshot.worldAnchor,
      effectiveWindows,
      resolveTimeline
    ),
  ];

  const boxX: Rect = { x: nextX, y: baseY, w: ECHO_WIDTH, h: ECHO_HEIGHT };
  for (const solid of xSolids) {
    if (!rectsOverlap(boxX, solid)) continue;
    if (stepX > 0) {
      nextX = solid.x - ECHO_WIDTH;
      boxX.x = nextX;
      echo.vx = 0;
    } else if (stepX < 0) {
      nextX = solid.x + solid.w;
      boxX.x = nextX;
      echo.vx = 0;
    }
  }
  echo.x = nextX;

  // --- Axis-separated AABB resolution: Y second ---
  const prevBottom = baseY + ECHO_HEIGHT;
  let nextY = baseY + echo.vy * dt;
  let grounded = false;
  let onMovingPlatform = false;

  const ySolids: Rect[] = [
    ...level.platforms,
    ...collectSolidGatesForSpan(
      level,
      worlds,
      Math.min(baseY, nextY),
      Math.max(baseY, nextY) + ECHO_HEIGHT,
      snapshot.worldAnchor,
      effectiveWindows,
      resolveTimeline
    ),
  ];

  const boxY: Rect = { x: echo.x, y: nextY, w: ECHO_WIDTH, h: ECHO_HEIGHT };
  for (const solid of ySolids) {
    if (!rectsOverlap(boxY, solid)) continue;
    if (echo.vy >= 0) {
      nextY = solid.y - ECHO_HEIGHT;
      boxY.y = nextY;
      echo.vy = 0;
      grounded = true;
    } else if (echo.vy < 0) {
      nextY = solid.y + solid.h;
      boxY.y = nextY;
      echo.vy = 0;
    }
  }

  // Top-solid Brittle Bridges and Moving Platforms (overlap-aware per foot contact)
  if (echo.vy >= 0) {
    const nextBottom = nextY + ECHO_HEIGHT;
    const { supportTopY: bridgeTopY, touchedBridgeIds } = findSupportingBridgeIds(
      level,
      worlds,
      echo.x,
      prevBottom,
      nextBottom,
      snapshot.worldAnchor,
      effectiveWindows,
      resolveTimeline
    );
    const moverSupport = findSupportingMovingPlatform(
      level,
      worlds,
      echo.x,
      prevBottom,
      nextBottom,
      snapshot.worldAnchor,
      effectiveWindows,
      resolveTimeline
    );

    const moverTopY = moverSupport ? moverSupport.topY : null;
    const useBridge =
      bridgeTopY !== null &&
      nextBottom >= bridgeTopY &&
      (moverTopY === null || bridgeTopY <= moverTopY);
    const useMover =
      moverTopY !== null &&
      nextBottom >= moverTopY &&
      (!useBridge);

    if (useBridge && bridgeTopY !== null) {
      nextY = bridgeTopY - ECHO_HEIGHT;
      echo.vy = 0;
      grounded = true;

      for (const bridgeId of touchedBridgeIds) {
        const alreadyTouched = eventLog.some(
          (evt) => evt.type === 'BRIDGE_TOUCHED' && evt.entityId === bridgeId
        );
        if (!alreadyTouched) {
          eventLog.push({
            type: 'BRIDGE_TOUCHED',
            entityId: bridgeId,
            at: nextWorldTime,
          });
        }
      }
    } else if (useMover && moverTopY !== null) {
      nextY = moverTopY - ECHO_HEIGHT;
      echo.vy = 0;
      grounded = true;
      onMovingPlatform = true;
    }
  }

  echo.y = nextY;
  echo.grounded = grounded;

  const echoRect: Rect = { x: echo.x, y: echo.y, w: ECHO_WIDTH, h: ECHO_HEIGHT };

  // Track crossing the first pit onto the middle/right ledge
  if (level.brittleBridges.length > 0) {
    const firstBridgeRight = Math.min(...level.brittleBridges.map((b) => b.x + b.w));
    if (echo.x >= firstBridgeRight - 4 && echo.grounded) {
      state.hasCrossedPit = true;
    }
  }

  if (onMovingPlatform) {
    state.ridingPlatform = true;
  } else if (echo.grounded && (level.movingPlatforms?.length ?? 0) > 0) {
    const firstMover = level.movingPlatforms![0];
    if (echo.x + ECHO_WIDTH <= firstMover.x1 + 4) {
      state.ridingPlatform = false;
    }
    if (echo.x >= firstMover.x2 + firstMover.w - 4) {
      state.hasCrossedPit = true;
    }
  }

  if ((level.quantumZones?.length ?? 0) >= 2 && echo.grounded) {
    const z1 = level.quantumZones![0];
    const z2 = level.quantumZones![1];
    if (echo.x >= z1.x + z1.w && echo.x + ECHO_WIDTH <= z2.x) {
      state.reachedMidPad = true;
    }
  }

  // Lever interaction
  for (const lever of level.levers) {
    const leverHitbox: Rect = {
      x: lever.x - 16,
      y: lever.y - 24,
      w: 32,
      h: 32,
    };
    if (!rectsOverlap(echoRect, leverHitbox)) continue;
    const alreadyPulled = eventLog.some(
      (evt) => evt.type === 'LEVER_PULLED' && evt.entityId === lever.id
    );
    if (!alreadyPulled) {
      eventLog.push({
        type: 'LEVER_PULLED',
        entityId: lever.id,
        at: nextWorldTime,
      });
    }
  }

  // Hazards: Spikes, Lasers, Quantum Hazards, Out-of-bounds
  let hitHazard = echo.y > level.worldHeight + 40;

  if (!hitHazard) {
    for (const spike of level.spikes) {
      const spikeHitbox: Rect = {
        x: spike.x + PHYSICS.SPIKE_INSET_X,
        y: spike.y + PHYSICS.SPIKE_INSET_TOP,
        w: Math.max(2, spike.w - PHYSICS.SPIKE_INSET_X * 2),
        h: Math.max(2, spike.h - PHYSICS.SPIKE_INSET_TOP),
      };
      if (rectsOverlap(echoRect, spikeHitbox)) {
        hitHazard = true;
        break;
      }
    }
  }

  if (!hitHazard) {
    for (let i = 0; i < level.lasers.length; i++) {
      const laser = level.lasers[i];
      const beamRect: Rect = {
        x: laser.x - PHYSICS.LASER_BEAM_HALF_WIDTH,
        y: laser.y,
        w: PHYSICS.LASER_BEAM_HALF_WIDTH * 2,
        h: laser.height,
      };
      if (!rectsOverlap(echoRect, beamRect)) continue;
      const sampleY = clamp(echo.y + ECHO_HEIGHT / 2, laser.y + 1, laser.y + laser.height - 1);
      const owner = ownerAtWorldPoint(
        laser.x,
        sampleY,
        snapshot.worldAnchor,
        effectiveWindows,
        resolveTimeline
      );
      if (worlds[owner].lasers[i].lethal) {
        hitHazard = true;
        break;
      }
    }
  }

  if (!hitHazard && (level.quantumZones?.length ?? 0) > 0) {
    for (const tl of ['past', 'present', 'future'] as const) {
      if (tl !== 'present' && !effectiveWindows[tl]) continue;
      for (const qh of worlds[tl].quantumHazards) {
        if (!qh.lethal) continue;
        const padX = qh.kind === 'strike' ? 4 : 2;
        const padY = 2;
        const qhHitbox: Rect = {
          x: qh.x + padX,
          y: qh.y + padY,
          w: Math.max(2, qh.w - padX * 2),
          h: Math.max(2, qh.h - padY * 2),
        };
        if (!rectsOverlap(echoRect, qhHitbox)) continue;
        const sampleX = clamp(echo.x + ECHO_WIDTH / 2, qhHitbox.x, qhHitbox.x + qhHitbox.w);
        const sampleY = clamp(echo.y + ECHO_HEIGHT / 2, qhHitbox.y, qhHitbox.y + qhHitbox.h);
        const owner = ownerAtWorldPoint(
          sampleX,
          sampleY,
          snapshot.worldAnchor,
          effectiveWindows,
          resolveTimeline
        );
        if (owner === tl) {
          hitHazard = true;
          break;
        }
      }
      if (hitHazard) break;
    }
  }

  if (hitHazard) {
    echo.dead = true;
    echo.vx = 0;
    echo.vy = 0;
    echo.grounded = false;
    state.respawnTimer = PHYSICS.RESPAWN_DELAY;
  }

  // Win condition: SYNC CORE Portal
  const portalHitbox: Rect = {
    x: level.portal.x + PHYSICS.PORTAL_INSET,
    y: level.portal.y + PHYSICS.PORTAL_INSET,
    w: Math.max(4, level.portal.w - PHYSICS.PORTAL_INSET * 2),
    h: Math.max(4, level.portal.h - PHYSICS.PORTAL_INSET * 2),
  };
  const levelCleared = !echo.dead && rectsOverlap(echoRect, portalHitbox);

  const nextSnapshot: WorldSnapshot = {
    ...snapshot,
    worldTime: nextWorldTime,
    echo,
    eventLog,
    levelCleared,
    futureStatus: buildFutureStatus(level, state, nextWorldTime),
  };
  nextSnapshot.activeTutorialId = resolveActiveTutorialId(
    level,
    nextSnapshot,
    state,
    effectiveWindows
  );
  return nextSnapshot;
}

export function stepPhysics(
  snapshot: WorldSnapshot,
  level: LevelConfig,
  input: InputState,
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  dt: number,
  explicitState?: PhysicsTransientState,
  resolveTimeline: typeof resolveTimelineAt = resolveTimelineAt,
  rng: () => number = Math.random
): WorldSnapshot {
  const state = explicitState ?? getOrCreateTransientState(level, snapshot);
  const clampedDt = Math.max(0, Math.min(PHYSICS.MAX_FRAME_DT, dt));

  if (clampedDt === 0) {
    const activeWins = filterEffectiveWindows(level, windows, state, snapshot.worldTime);
    return {
      ...snapshot,
      activeTutorialId: resolveActiveTutorialId(level, snapshot, state, activeWins),
      futureStatus: buildFutureStatus(level, state, snapshot.worldTime),
    };
  }

  return stepFixedTick(snapshot, level, input, windows, clampedDt, state, resolveTimeline, rng);
}
