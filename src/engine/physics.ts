/**
 * [Person 2 — feat/engine]
 * Fixed-timestep Echo physics, overlap-aware collision queries,
 * eventLog mutations, hazard respawn, portal detection, and tutorial progression.
 */

import {
  LevelConfig,
  Rect,
  TIMELINE_OFFSET_SEC,
  TimelineMode,
  TutorialTrigger,
  WorldEvent,
} from '../shared/types';
import { InputState, WindowBounds, WorldSnapshot } from '../shared/protocol';
import { resolveTimelineAt } from '../sync/overlap';
import { ECHO_HEIGHT, ECHO_WIDTH, PHYSICS } from './constants';
import { EvaluatedWorld, evaluateWorld } from './timeline';

export interface PhysicsTransientState {
  coyoteTimer: number;
  jumpBufferTimer: number;
  prevJumpInput: boolean;
  prevRestartInput: boolean;
  respawnTimer: number;
  hasSeenBridgeCrumble: boolean;
  hasCrossedPit: boolean;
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
    // Preserve input edge-detection history across resets so holding R/Space doesn't retrigger.
    const { prevJumpInput, prevRestartInput } = state;
    state = createPhysicsState();
    state.prevJumpInput = prevJumpInput;
    state.prevRestartInput = prevRestartInput;
    transientStatesByLevel.set(level.id, state);
  }
  return state;
}

export function createInitialSnapshot(
  level: LevelConfig,
  worldAnchor: { x: number; y: number }
): WorldSnapshot {
  const startTut = level.tutorialSteps?.find((s) => s.trigger === 'START') ?? level.tutorialSteps?.[0];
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

  const leverPulled = snapshot.eventLog.some((e) => e.type === 'LEVER_PULLED');
  const futureOverGate = level.gates.some((gate) =>
    isTimelineOverRect('future', gate, snapshot.worldAnchor, windows)
  );
  const laserSyncedByLens =
    level.lasers.length >= 2 &&
    (isTimelineOverRect(
      'future',
      {
        x: level.lasers[1].x - 10,
        y: level.lasers[1].y,
        w: 20,
        h: level.lasers[1].height,
      },
      snapshot.worldAnchor,
      windows
    ) ||
      isTimelineOverRect(
        'past',
        {
          x: level.lasers[0].x - 10,
          y: level.lasers[0].y,
          w: 20,
          h: level.lasers[0].height,
        },
        snapshot.worldAnchor,
        windows
      ));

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
    past: evaluateWorld(level, worldTime + TIMELINE_OFFSET_SEC.past, eventLog),
    present: evaluateWorld(level, worldTime + TIMELINE_OFFSET_SEC.present, eventLog),
    future: evaluateWorld(level, worldTime + TIMELINE_OFFSET_SEC.future, eventLog),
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

function stepFixedTick(
  snapshot: WorldSnapshot,
  level: LevelConfig,
  input: InputState,
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  dt: number,
  state: PhysicsTransientState,
  resolveTimeline: typeof resolveTimelineAt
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
    return createInitialSnapshot(level, snapshot.worldAnchor);
  }

  if (snapshot.levelCleared) {
    return {
      ...snapshot,
      activeTutorialId: resolveActiveTutorialId(level, snapshot, state, windows),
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
      const respawned: WorldSnapshot = {
        ...snapshot,
        worldTime: nextWorldTime,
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
      };
      respawned.activeTutorialId = resolveActiveTutorialId(level, respawned, state, windows);
      return respawned;
    }

    const waiting: WorldSnapshot = {
      ...snapshot,
      worldTime: nextWorldTime,
      activeTutorialId: resolveActiveTutorialId(level, snapshot, state, windows),
    };
    return waiting;
  }

  // Prune stale bridge crumble event only if Echo backed off to left side and Past finished crumbling
  eventLog = eventLog.filter((evt) => {
    if (evt.type !== 'BRIDGE_TOUCHED') return true;
    const bridge = level.brittleBridges.find((b) => b.id === evt.entityId);
    if (!bridge) return true;
    const expiredPastGrace =
      nextWorldTime >=
      evt.at + bridge.crumbleDelay + 2.0 + PHYSICS.BRIDGE_AUTO_REFORM_AFTER_PAST_SEC;
    const echoStillLeft = snapshot.echo.x + ECHO_WIDTH < bridge.x && !state.hasCrossedPit;
    return !(expiredPastGrace && echoStillLeft);
  });

  const worlds = evaluateAllTimelines(level, nextWorldTime, eventLog);

  // Track if Echo has seen a bridge crumble in Present
  if (worlds.present.bridges.some((b) => b.state === 'crumbled')) {
    state.hasSeenBridgeCrumble = true;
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
  let nextX = clamp(echo.x + echo.vx * dt, 0, level.worldWidth - ECHO_WIDTH);
  const xSolids: Rect[] = [
    ...level.platforms,
    ...collectSolidGatesForSpan(
      level,
      worlds,
      echo.y + 1,
      echo.y + ECHO_HEIGHT - 1,
      snapshot.worldAnchor,
      windows,
      resolveTimeline
    ),
    ...worlds.present.movingPlatforms,
  ];

  const boxX: Rect = { x: nextX, y: echo.y, w: ECHO_WIDTH, h: ECHO_HEIGHT };
  for (const solid of xSolids) {
    if (!rectsOverlap(boxX, solid)) continue;
    if (echo.vx > 0) {
      nextX = solid.x - ECHO_WIDTH;
      boxX.x = nextX;
      echo.vx = 0;
    } else if (echo.vx < 0) {
      nextX = solid.x + solid.w;
      boxX.x = nextX;
      echo.vx = 0;
    }
  }
  echo.x = nextX;

  // --- Axis-separated AABB resolution: Y second ---
  const prevBottom = echo.y + ECHO_HEIGHT;
  let nextY = echo.y + echo.vy * dt;
  let grounded = false;

  const ySolids: Rect[] = [
    ...level.platforms,
    ...collectSolidGatesForSpan(
      level,
      worlds,
      Math.min(echo.y, nextY),
      Math.max(echo.y, nextY) + ECHO_HEIGHT,
      snapshot.worldAnchor,
      windows,
      resolveTimeline
    ),
    ...worlds.present.movingPlatforms,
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

  // Top-solid Brittle Bridges (overlap-aware per foot contact)
  if (echo.vy >= 0) {
    const { supportTopY, touchedBridgeIds } = findSupportingBridgeIds(
      level,
      worlds,
      echo.x,
      prevBottom,
      nextY + ECHO_HEIGHT,
      snapshot.worldAnchor,
      windows,
      resolveTimeline
    );

    if (supportTopY !== null && nextY + ECHO_HEIGHT >= supportTopY) {
      nextY = supportTopY - ECHO_HEIGHT;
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

  // Hazards: Spikes, Lasers, Out-of-bounds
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
        windows,
        resolveTimeline
      );
      if (worlds[owner].lasers[i].lethal) {
        hitHazard = true;
        break;
      }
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
  };
  nextSnapshot.activeTutorialId = resolveActiveTutorialId(level, nextSnapshot, state, windows);
  return nextSnapshot;
}

export function stepPhysics(
  snapshot: WorldSnapshot,
  level: LevelConfig,
  input: InputState,
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  dt: number,
  explicitState?: PhysicsTransientState,
  resolveTimeline: typeof resolveTimelineAt = resolveTimelineAt
): WorldSnapshot {
  const state = explicitState ?? getOrCreateTransientState(level, snapshot);
  const clampedDt = Math.max(0, Math.min(PHYSICS.MAX_FRAME_DT, dt));

  if (clampedDt === 0) {
    return {
      ...snapshot,
      activeTutorialId: resolveActiveTutorialId(level, snapshot, state, windows),
    };
  }

  return stepFixedTick(snapshot, level, input, windows, clampedDt, state, resolveTimeline);
}
