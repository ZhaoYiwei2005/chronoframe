/**
 * [Person 2 — feat/engine]
 * Fixed-timestep Echo physics, overlap-aware collision queries,
 * eventLog mutations, hazard respawn, portal detection, and tutorial progression.
 */

import {
  getTimelineOffset,
  isWindowCursed,
  isWindowEnabled,
  LevelConfig,
  Rect,
  TimelineMode,
  TutorialTrigger,
  WorldEvent,
} from '../shared/types';
import { InputState, WindowBounds, WorldSnapshot } from '../shared/protocol';
import { resolveTimelineAt } from '../sync/overlap';
import { ECHO_HEIGHT, ECHO_WIDTH, PHYSICS } from './constants';
import { EvaluatedWorld, evaluateWorld, findObservableQuantumPair } from './timeline';
import { findEvent, resolveMechanisms } from './mechanisms';

export interface PhysicsTransientState {
  coyoteTimer: number;
  jumpBufferTimer: number;
  prevJumpInput: boolean;
  prevRestartInput: boolean;
  respawnTimer: number;
  hasSeenBridgeCrumble: boolean;
  hasCrossedPit: boolean;
  ridingPlatform: boolean;
  boardingClockStarted: boolean;
  boardingHoldElapsedSec: number;
  justRespawned: boolean;
  reachedMidPad: boolean;
  prevInteractInput: boolean;
  /** Ladder Echo is currently climbing / hanging on (null when not on a ladder). */
  onLadderId: string | null;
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
    boardingClockStarted: false,
    boardingHoldElapsedSec: 0,
    justRespawned: false,
    reachedMidPad: false,
    prevInteractInput: false,
    onLadderId: null,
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

function generateLaserSequence(level: LevelConfig, rng: () => number): number[] | undefined {
  const firstSeq = level.laserSequences?.[0];
  if (!firstSeq) return undefined;
  const middleStart = 1;
  const exitSlot = firstSeq.slotCount - 1;
  const middleSlots: number[] = [];
  for (let s = middleStart; s < exitSlot; s++) {
    middleSlots.push(s);
  }
  const pool = [...middleSlots];
  const seq: number[] = [];
  for (let r = 0; r < firstSeq.rounds - 1; r++) {
    if (pool.length === 0) {
      pool.push(...middleSlots);
    }
    const pickIdx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
    seq.push(pool.splice(pickIdx, 1)[0]);
  }
  seq.push(exitSlot);
  return seq;
}

function filterEffectiveWindows(
  level: LevelConfig,
  windows: Partial<Record<TimelineMode, WindowBounds>>
): Partial<Record<TimelineMode, WindowBounds>> {
  const filtered: Partial<Record<TimelineMode, WindowBounds>> = {};
  for (const mode of ['past', 'present', 'future'] as const) {
    const win = windows[mode];
    if (!win) continue;
    if (!isWindowEnabled(level, mode)) continue;
    filtered[mode] = win;
  }
  return filtered;
}

export function createInitialSnapshot(
  level: LevelConfig,
  worldAnchor: { x: number; y: number },
  rng: () => number = Math.random
): WorldSnapshot {
  const startTut = level.tutorialSteps?.find((s) => s.trigger === 'START') ?? level.tutorialSteps?.[0];
  const hasBoardingPreview = level.movingPlatforms?.some(platform =>
    platform.waitForBoardingIn && (platform.pauseForBoardingAtSec ?? 0) > 0
  );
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
    activeTutorialId: !hasBoardingPreview && startTut ? startTut.id : null,
    levelCleared: false,
    worldAnchor: { ...worldAnchor },
    laserSequence: generateLaserSequence(level, rng),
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

/** Sample start/mid/end points within the overlap between an Echo axis span and a world rect. */
function sampleAxisSpan(
  echoPos: number,
  echoSize: number,
  rectPos: number,
  rectSize: number,
  inset = 2
): number[] {
  const overlapStart = Math.max(echoPos + inset, rectPos + 1);
  const overlapEnd = Math.min(echoPos + echoSize - inset, rectPos + rectSize - 1);
  return overlapStart <= overlapEnd
    ? [overlapStart, (overlapStart + overlapEnd) / 2, overlapEnd]
    : [clamp(echoPos + echoSize / 2, rectPos + 1, rectPos + rectSize - 1)];
}

/** Sample left/mid/right horizontal contact points within the Echo–rect overlap span. */
function sampleXsForSpan(echoX: number, rect: Rect): number[] {
  return sampleAxisSpan(echoX, ECHO_WIDTH, rect.x, rect.w, 2);
}

function isEchoTouchingOwnerHazard(
  echo: WorldSnapshot['echo'],
  hitbox: Rect,
  worldAnchor: { x: number; y: number },
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  resolveTimeline: typeof resolveTimelineAt,
  isLethalInTimeline: (owner: TimelineMode) => boolean
): boolean {
  const sampleXs = sampleAxisSpan(echo.x, ECHO_WIDTH, hitbox.x, hitbox.w, 2);
  const sampleYs = sampleAxisSpan(echo.y, ECHO_HEIGHT, hitbox.y, hitbox.h, 1);
  for (const sx of sampleXs) {
    for (const sy of sampleYs) {
      const owner = ownerAtWorldPoint(sx, sy, worldAnchor, windows, resolveTimeline);
      if (isLethalInTimeline(owner)) return true;
    }
  }
  return false;
}

function resetTransientState(
  state: PhysicsTransientState,
  options: { keepBridgeCrumble: boolean; justRespawned: boolean }
): void {
  state.coyoteTimer = 0;
  state.jumpBufferTimer = 0;
  state.respawnTimer = 0;
  if (!options.keepBridgeCrumble) {
    state.hasSeenBridgeCrumble = false;
  }
  state.hasCrossedPit = false;
  state.ridingPlatform = false;
  state.boardingClockStarted = false;
  state.boardingHoldElapsedSec = 0;
  state.justRespawned = options.justRespawned;
  state.reachedMidPad = false;
  state.onLadderId = null;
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

  if (level.balloonBox) {
    const has = (type: WorldEvent['type'], id?: string) =>
      snapshot.eventLog.some((e) => e.type === type && (id === undefined || e.entityId === id));
    const ordered: Array<[TutorialTrigger, boolean]> = [
      ['PORTAL_OPENED', !!level.portalOpenOnSwitch && has('SWITCH_HIT', level.portalOpenOnSwitch)],
      ['PLATE_LATCHED', has('PLATE_LATCHED')],
      ['BOX_RELEASED', has('BOX_RELEASED')],
      ['BOX_ON_PLATE', has('BOX_DROPPED')],
      ['BOX_PICKED', has('BOX_PICKED')],
      ['CHECKPOINT_REACHED', has('CHECKPOINT_REACHED')],
      [
        'LADDER_APPEARED',
        (level.ladders ?? []).some((l) => !!l.appearOnSwitch && has('SWITCH_HIT', l.appearOnSwitch)),
      ],
    ];
    for (const [trigger, reached] of ordered) {
      if (reached && byTrigger.has(trigger)) return byTrigger.get(trigger)!;
    }
  }

  const boardingPlatform = level.movingPlatforms?.find(platform => platform.waitForBoardingIn);
  if (boardingPlatform && !state.boardingClockStarted) {
    if (snapshot.worldTime < (boardingPlatform.pauseForBoardingAtSec ?? 0)) return null;
    if (state.boardingHoldElapsedSec > 0 && byTrigger.has('BOARDING_PAUSE')) {
      return byTrigger.get('BOARDING_PAUSE')!;
    }
  }

  if ((level.quantumZones?.length ?? 0) > 0) {
    const obsZ1 = snapshot.eventLog.some((e) => e.type === 'PAIR_OBSERVED' && e.entityId === 'z1');
    const obsZ2 = snapshot.eventLog.some((e) => e.type === 'PAIR_OBSERVED' && e.entityId === 'z2');

    if (obsZ2 && byTrigger.has('FUTURE_OBSERVED_Z2')) {
      return byTrigger.get('FUTURE_OBSERVED_Z2')!;
    }
    if ((state.reachedMidPad || snapshot.echo.x >= 380) && byTrigger.has('REACHED_MID_PAD')) {
      return byTrigger.get('REACHED_MID_PAD')!;
    }
    if (obsZ1 && byTrigger.has('FUTURE_OBSERVED_Z1')) {
      return byTrigger.get('FUTURE_OBSERVED_Z1')!;
    }
  }

  if ((level.laserSequences?.length ?? 0) > 0) {
    const seq = level.laserSequences![0];
    const totalRect: Rect = {
      x: seq.x,
      y: seq.y,
      w: seq.slotWidth * seq.slotCount,
      h: seq.height,
    };
    const lockCloseTime = seq.initialLockSec + seq.moveSec;
    if (
      snapshot.worldTime >= lockCloseTime &&
      snapshot.echo.x + ECHO_WIDTH <= seq.x + seq.slotWidth &&
      byTrigger.has('LOCKED_OUTSIDE')
    ) {
      return byTrigger.get('LOCKED_OUTSIDE')!;
    }
    const finalStart = seq.initialLockSec + (seq.rounds - 1) * (seq.moveSec + seq.holdSec);
    if (snapshot.worldTime >= finalStart && byTrigger.has('FINAL_ROUND_OPEN')) {
      return byTrigger.get('FINAL_ROUND_OPEN')!;
    }
    const round2Start = seq.initialLockSec + (seq.moveSec + seq.holdSec);
    if (snapshot.worldTime >= round2Start && byTrigger.has('ROUND_1_SAFE')) {
      return byTrigger.get('ROUND_1_SAFE')!;
    }
    if (
      isTimelineOverRect('future', totalRect, snapshot.worldAnchor, windows) &&
      byTrigger.has('FUTURE_OVER_LASERS')
    ) {
      return byTrigger.get('FUTURE_OVER_LASERS')!;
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

  const rideInstructionActive = boardingPlatform ? state.boardingClockStarted : state.ridingPlatform;
  if (rideInstructionActive && byTrigger.has('ON_MOVING_PLATFORM')) {
    return byTrigger.get('ON_MOVING_PLATFORM')!;
  }

  const firstMover = level.movingPlatforms?.[0];
  const pastOverDock = firstMover
    ? firstMover.waitForBoardingIn
      ? ownerAtWorldPoint(
          firstMover.x1 + firstMover.w / 2, firstMover.y1 + 2,
          snapshot.worldAnchor, windows, resolveTimelineAt
        ) === firstMover.waitForBoardingIn
      : isTimelineOverRect(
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
  eventLog: WorldEvent[],
  laserSequence?: number[]
): Record<TimelineMode, EvaluatedWorld> {
  return {
    past: evaluateWorld(level, worldTime + getTimelineOffset(level, 'past'), eventLog, {
      laserSequence,
    }),
    present: evaluateWorld(level, worldTime + getTimelineOffset(level, 'present'), eventLog, {
      laserSequence,
    }),
    future: evaluateWorld(level, worldTime + getTimelineOffset(level, 'future'), eventLog, {
      laserSequence,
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
): { supportTopY: number | null; touchedBridges: Array<{ id: string; owner: TimelineMode }> } {
  let supportTopY: number | null = null;
  const touchedBridges: Array<{ id: string; owner: TimelineMode }> = [];

  for (let i = 0; i < level.brittleBridges.length; i++) {
    const bridge = level.brittleBridges[i];
    if (echoX + ECHO_WIDTH <= bridge.x || echoX >= bridge.x + bridge.w) continue;
    if (prevBottom > bridge.y + 6 || nextBottom < bridge.y) continue;

    const sampleXs = sampleXsForSpan(echoX, bridge);

    let touchingOwner: TimelineMode | null = null;
    for (const sx of sampleXs) {
      const owner = ownerAtWorldPoint(sx, bridge.y + 2, worldAnchor, windows, resolveTimeline);
      if (!worlds[owner].bridges[i].solid) continue;
      if (
        touchingOwner === null ||
        getTimelineOffset(level, owner) > getTimelineOffset(level, touchingOwner)
      ) {
        touchingOwner = owner;
      }
    }

    if (touchingOwner !== null) {
      if (supportTopY === null || bridge.y < supportTopY) {
        supportTopY = bridge.y;
      }
      touchedBridges.push({ id: bridge.id, owner: touchingOwner });
    }
  }

  return { supportTopY, touchedBridges };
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

      const sampleXs = sampleXsForSpan(echoX, mp);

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

/** Balloon box top surface, read in whichever timeline owns Echo's feet (objects have copies). */
function findSupportingBox(
  worlds: Record<TimelineMode, EvaluatedWorld>,
  echoX: number,
  prevBottom: number,
  nextBottom: number,
  worldAnchor: { x: number; y: number },
  windows: Partial<Record<TimelineMode, WindowBounds>>,
  resolveTimeline: typeof resolveTimelineAt
): { owner: TimelineMode; topY: number } | null {
  let best: { owner: TimelineMode; topY: number } | null = null;
  for (const tl of ['past', 'present', 'future'] as const) {
    const box = worlds[tl].box;
    if (!box || !box.solid) continue;
    if (echoX + ECHO_WIDTH <= box.x || echoX >= box.x + box.w) continue;
    if (prevBottom > box.y + 8 || nextBottom < box.y) continue;
    const owned = sampleXsForSpan(echoX, box).some(
      (sx) => ownerAtWorldPoint(sx, box.y + 2, worldAnchor, windows, resolveTimeline) === tl
    );
    if (owned && (!best || box.y < best.topY)) best = { owner: tl, topY: box.y };
  }
  return best;
}

/** Inset (px) from Echo's edges when sampling for a cursed lens, so grazing a corner is forgiven. */
const CURSED_LENS_INSET = 3;

/**
 * Cursed lens rule: Echo dies the moment any part of their body is owned by a cursed timeline
 * window (e.g. the pink FUTURE in Level 4). Ownership goes through the normal overlap resolver,
 * so a window that is not on top at that point does not count.
 */
export function isEchoInCursedLens(
  level: LevelConfig,
  echo: WorldSnapshot['echo'],
  worldAnchor: { x: number; y: number },
  effectiveWindows: Partial<Record<TimelineMode, WindowBounds>>,
  resolveTimeline: typeof resolveTimelineAt = resolveTimelineAt
): boolean {
  const cursedModes = (['past', 'future'] as const).filter(
    (mode) => effectiveWindows[mode] && isWindowCursed(level, mode)
  );
  if (cursedModes.length === 0) return false;

  const xs = [
    echo.x + CURSED_LENS_INSET,
    echo.x + ECHO_WIDTH / 2,
    echo.x + ECHO_WIDTH - CURSED_LENS_INSET,
  ];
  const ys = [
    echo.y + CURSED_LENS_INSET,
    echo.y + ECHO_HEIGHT / 2,
    echo.y + ECHO_HEIGHT - CURSED_LENS_INSET,
  ];
  for (const sx of xs) {
    for (const sy of ys) {
      const owner = ownerAtWorldPoint(sx, sy, worldAnchor, effectiveWindows, resolveTimeline);
      if ((cursedModes as readonly TimelineMode[]).includes(owner)) return true;
    }
  }
  return false;
}

function checkHazardHit(
  level: LevelConfig,
  echo: WorldSnapshot['echo'],
  echoRect: Rect,
  worlds: Record<TimelineMode, EvaluatedWorld>,
  worldAnchor: { x: number; y: number },
  effectiveWindows: Partial<Record<TimelineMode, WindowBounds>>,
  resolveTimeline: typeof resolveTimelineAt
): boolean {
  if (echo.y > level.worldHeight + 40) return true;

  if (isEchoInCursedLens(level, echo, worldAnchor, effectiveWindows, resolveTimeline)) return true;

  for (const spike of level.spikes) {
    const spikeHitbox: Rect = {
      x: spike.x + PHYSICS.SPIKE_INSET_X,
      y: spike.y + PHYSICS.SPIKE_INSET_TOP,
      w: Math.max(2, spike.w - PHYSICS.SPIKE_INSET_X * 2),
      h: Math.max(2, spike.h - PHYSICS.SPIKE_INSET_TOP),
    };
    if (rectsOverlap(echoRect, spikeHitbox)) return true;
  }

  for (let i = 0; i < level.lasers.length; i++) {
    const laser = level.lasers[i];
    const beamRect: Rect = {
      x: laser.x - PHYSICS.LASER_BEAM_HALF_WIDTH,
      y: laser.y,
      w: PHYSICS.LASER_BEAM_HALF_WIDTH * 2,
      h: laser.height,
    };
    if (!rectsOverlap(echoRect, beamRect)) continue;
    if (
      isEchoTouchingOwnerHazard(
        echo,
        beamRect,
        worldAnchor,
        effectiveWindows,
        resolveTimeline,
        (owner) => worlds[owner].lasers[i].lethal
      )
    ) {
      return true;
    }
  }

  // Plate-linked lasers (Level 5 laser I): lethal until their plate latches, per owning timeline
  for (let i = 0; i < (level.plateLasers?.length ?? 0); i++) {
    const laser = level.plateLasers![i];
    const beamRect: Rect = {
      x: laser.x - PHYSICS.LASER_BEAM_HALF_WIDTH,
      y: laser.y,
      w: PHYSICS.LASER_BEAM_HALF_WIDTH * 2,
      h: laser.height,
    };
    if (!rectsOverlap(echoRect, beamRect)) continue;
    if (
      isEchoTouchingOwnerHazard(
        echo,
        beamRect,
        worldAnchor,
        effectiveWindows,
        resolveTimeline,
        (owner) => worlds[owner].plateLasers[i]?.lethal ?? true
      )
    ) {
      return true;
    }
  }

  // Sequential 5-laser bays resolve across the full Echo body against each owning timeline
  for (let sIdx = 0; sIdx < worlds.present.laserSequences.length; sIdx++) {
    const presentSeq = worlds.present.laserSequences[sIdx];
    for (let slotIdx = 0; slotIdx < presentSeq.slots.length; slotIdx++) {
      const slot = presentSeq.slots[slotIdx];
      const bayHitbox: Rect = {
        x: slot.x + 6,
        y: slot.y,
        w: Math.max(4, slot.w - 12),
        h: slot.h,
      };
      if (!rectsOverlap(echoRect, bayHitbox)) continue;
      if (
        isEchoTouchingOwnerHazard(
          echo,
          bayHitbox,
          worldAnchor,
          effectiveWindows,
          resolveTimeline,
          (owner) => worlds[owner].laserSequences[sIdx]?.slots[slotIdx]?.active ?? false
        )
      ) {
        return true;
      }
    }
  }

  // Quantum hazards (Zone 1 skimmers & Zone 2 strikes) resolve across full Echo body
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
      if (
        isEchoTouchingOwnerHazard(
          echo,
          qhHitbox,
          worldAnchor,
          effectiveWindows,
          resolveTimeline,
          (owner) => owner === tl
        )
      ) {
        return true;
      }
    }
  }

  return false;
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
  const interactPressed = !!input.interact && !state.prevInteractInput;
  state.prevJumpInput = input.jump;
  state.prevRestartInput = input.restart;
  state.prevInteractInput = !!input.interact;

  if (restartPressed) {
    resetTransientState(state, { keepBridgeCrumble: false, justRespawned: false });
    return createInitialSnapshot(level, snapshot.worldAnchor, rng);
  }

  const effectiveWindows = filterEffectiveWindows(level, windows);

  if (snapshot.levelCleared) {
    return {
      ...snapshot,
      activeTutorialId: resolveActiveTutorialId(level, snapshot, state, effectiveWindows),
    };
  }

  // Preview departure before pausing the world; Echo's movement still uses the full physics step.
  const boardingPlatform = level.movingPlatforms?.find(platform => platform.waitForBoardingIn);
  const pauseAt = Math.max(0, boardingPlatform?.pauseForBoardingAtSec ?? 0);
  const waitingForBoarding = !!boardingPlatform && !state.boardingClockStarted;
  const nextWorldTime = waitingForBoarding
    ? Math.max(snapshot.worldTime, Math.min(snapshot.worldTime + dt, pauseAt))
    : snapshot.worldTime + dt;
  let eventLog = snapshot.eventLog.slice();

  // Handle death respawn countdown
  if (snapshot.echo.dead) {
    state.respawnTimer -= dt;
    if (state.respawnTimer <= 0) {
      resetTransientState(state, { keepBridgeCrumble: true, justRespawned: true });
      const checkpoint = level.checkpoint;
      if (checkpoint && findEvent(snapshot.eventLog, 'CHECKPOINT_REACHED', checkpoint.id)) {
        // Respawn at the checkpoint: the clock keeps running, only listed events survive.
        const fromCheckpoint: WorldSnapshot = {
          ...snapshot,
          worldTime: nextWorldTime,
          echo: {
            x: checkpoint.spawn.x,
            y: checkpoint.spawn.y,
            vx: 0,
            vy: 0,
            facing: -1,
            grounded: false,
            dead: false,
          },
          eventLog: snapshot.eventLog.filter((evt) => checkpoint.keepEntityIds.includes(evt.entityId)),
          laserSequence: generateLaserSequence(level, rng),
        };
        fromCheckpoint.activeTutorialId = resolveActiveTutorialId(level, fromCheckpoint, state, effectiveWindows);
        return fromCheckpoint;
      }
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
        laserSequence: generateLaserSequence(level, rng),
      };
      respawned.activeTutorialId = resolveActiveTutorialId(level, respawned, state, effectiveWindows);
      return respawned;
    }

    const waiting: WorldSnapshot = {
      ...snapshot,
      worldTime: nextWorldTime,
      activeTutorialId: resolveActiveTutorialId(level, snapshot, state, effectiveWindows),
    };
    return waiting;
  }

  // Quantum FUTURE observation: dragging FUTURE over a quantum zone collapses upcoming pairs
  if ((level.quantumZones?.length ?? 0) > 0 && isWindowEnabled(level, 'future') && effectiveWindows.future) {
    const futureLocalT = nextWorldTime + getTimelineOffset(level, 'future');
    for (const zone of level.quantumZones!) {
      if (!isTimelineOverRect('future', zone, snapshot.worldAnchor, effectiveWindows)) continue;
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
    }
  }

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

  const laserSequence = snapshot.laserSequence ?? generateLaserSequence(level, rng);
  const prevWorlds = evaluateAllTimelines(level, snapshot.worldTime, eventLog, laserSequence);
  const worlds = evaluateAllTimelines(level, nextWorldTime, eventLog, laserSequence);
  const ownerAt = (x: number, y: number) =>
    ownerAtWorldPoint(x, y, snapshot.worldAnchor, effectiveWindows, resolveTimeline);
  const mech = resolveMechanisms(level, nextWorldTime, eventLog, worlds, ownerAt);
  const closedHatches: Rect[] = (level.hatches ?? []).filter((h) => !mech.hatchOpen[h.id]);
  const jumpSwitches = (level.switches ?? []).filter((sw) => sw.kind === 'jump');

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

  // Ladders: hold Up/W/Space while touching one to climb; release to hang; step sideways to let go
  const echoCenterX = echo.x + ECHO_WIDTH / 2;
  const feetY = echo.y + ECHO_HEIGHT;
  const ladderHere = mech.activeLadders.find(
    (l) =>
      echoCenterX >= l.x - 4 &&
      echoCenterX <= l.x + l.w + 4 &&
      feetY >= l.y - 1 &&
      feetY <= l.y + l.h + 1
  );
  if (state.onLadderId && ladderHere?.id !== state.onLadderId) state.onLadderId = null;
  if (!state.onLadderId && ladderHere && input.jump) {
    state.onLadderId = ladderHere.id;
    echo.x = ladderHere.x + ladderHere.w / 2 - ECHO_WIDTH / 2;
    echo.vx = 0;
  }

  if (state.onLadderId && ladderHere) {
    state.jumpBufferTimer = 0;
    state.coyoteTimer = 0;
    echo.grounded = false;
    echo.vy = input.jump ? -PHYSICS.CLIMB_SPEED : 0;
    if (feetY + echo.vy * dt < ladderHere.y) echo.vy = (ladderHere.y - feetY) / dt;
  } else {
    // Jump (coyote + buffered)
    if (state.jumpBufferTimer > 0 && state.coyoteTimer > 0) {
      echo.vy = PHYSICS.JUMP_VELOCITY;
      echo.grounded = false;
      state.coyoteTimer = 0;
      state.jumpBufferTimer = 0;
    }

    // Gravity
    echo.vy = Math.min(PHYSICS.MAX_FALL_SPEED, echo.vy + PHYSICS.GRAVITY * dt);
  }

  // --- Axis-separated AABB resolution: X first ---
  const stepX = carryDx + echo.vx * dt;
  let nextX = clamp(echo.x + stepX, 0, level.worldWidth - ECHO_WIDTH);
  const baseY = echo.y + carryDy;
  const xSolids: Rect[] = [
    ...level.platforms,
    ...closedHatches,
    ...jumpSwitches,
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
  let onBoardingPlatform = false;

  const ySolids: Rect[] = [
    ...level.platforms,
    ...closedHatches,
    ...jumpSwitches,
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
  // Jump switches fire when Echo's head hits them on the way up
  if (echo.vy < 0) {
    for (const sw of jumpSwitches) {
      if (rectsOverlap(boxY, sw) && !findEvent(eventLog, 'SWITCH_HIT', sw.id)) {
        eventLog.push({ type: 'SWITCH_HIT', entityId: sw.id, at: nextWorldTime });
      }
    }
  }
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
    const { supportTopY: bridgeTopY, touchedBridges } = findSupportingBridgeIds(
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

      for (const { id: bridgeId, owner } of touchedBridges) {
        const alreadyTouched = eventLog.some(
          (evt) => evt.type === 'BRIDGE_TOUCHED' && evt.entityId === bridgeId
        );
        if (!alreadyTouched) {
          // Record touch in the timeline where Echo actually stepped on the bridge so
          // stepping directly inside PAST still crumbles in crumbleDelay (0.3s).
          eventLog.push({
            type: 'BRIDGE_TOUCHED',
            entityId: bridgeId,
            at: nextWorldTime + getTimelineOffset(level, owner),
          });
        }
      }
    } else if (useMover && moverSupport) {
      nextY = moverSupport.topY - ECHO_HEIGHT;
      echo.vy = 0;
      grounded = true;
      onMovingPlatform = true;
      onBoardingPlatform = level.movingPlatforms?.[moverSupport.index] === boardingPlatform
        && moverSupport.owner === boardingPlatform?.waitForBoardingIn;
    } else if (level.balloonBox) {
      const boxSupport = findSupportingBox(
        worlds,
        echo.x,
        prevBottom,
        nextBottom,
        snapshot.worldAnchor,
        effectiveWindows,
        resolveTimeline
      );
      if (boxSupport && nextBottom >= boxSupport.topY) {
        nextY = boxSupport.topY - ECHO_HEIGHT;
        echo.vy = 0;
        grounded = true;
      }
    }
  }

  echo.y = nextY;
  echo.grounded = grounded;

  if (waitingForBoarding) {
    if (snapshot.worldTime >= pauseAt && onBoardingPlatform) {
      const delay = Math.max(0, boardingPlatform!.boardingDelaySec ?? 0);
      state.boardingHoldElapsedSec = Math.min(delay, state.boardingHoldElapsedSec + dt);
      if (state.boardingHoldElapsedSec + 1e-9 >= delay) state.boardingClockStarted = true;
    } else {
      // Preview support does not count; losing support during the hold starts its delay over.
      state.boardingHoldElapsedSec = 0;
    }
  }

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

  if ((level.quantumZones?.length ?? 0) > 0 && echo.x >= 380) {
    state.reachedMidPad = true;
  }

  // Floor switches fire when Echo touches them
  for (const sw of level.switches ?? []) {
    if (sw.kind !== 'floor' || findEvent(eventLog, 'SWITCH_HIT', sw.id)) continue;
    if (rectsOverlap(echoRect, { x: sw.x, y: sw.y - 4, w: sw.w, h: sw.h + 4 })) {
      eventLog.push({ type: 'SWITCH_HIT', entityId: sw.id, at: nextWorldTime });
    }
  }

  // Balloon box: E/F picks it up from its pedestal and drops it on its plate; it floats up
  // as soon as Echo steps away from it sideways while it sits on the plate.
  const boxCfg = level.balloonBox;
  const presentBox = worlds.present.box;
  if (boxCfg && presentBox) {
    const near = (r: Rect, pad: number) =>
      rectsOverlap(echoRect, { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 });
    if (interactPressed && presentBox.state === 'pedestal' && near(presentBox, 6)) {
      eventLog.push({ type: 'BOX_PICKED', entityId: boxCfg.id, at: nextWorldTime });
    } else if (interactPressed && presentBox.state === 'carried') {
      const plate = level.pressurePlates?.find((p) => p.id === boxCfg.dropPlateId);
      const cx = echo.x + ECHO_WIDTH / 2;
      if (
        plate &&
        echo.grounded &&
        cx >= plate.x - 8 &&
        cx <= plate.x + plate.w + 8 &&
        Math.abs(echo.y + ECHO_HEIGHT - (plate.y + plate.h)) < 2
      ) {
        eventLog.push({ type: 'BOX_DROPPED', entityId: boxCfg.id, at: nextWorldTime });
      }
    } else if (presentBox.state === 'onPlate') {
      // Let go = stepped away sideways (jumping straight up to stand on it still holds it).
      const besideOrOn =
        echo.x < presentBox.x + presentBox.w + 2 &&
        echo.x + ECHO_WIDTH > presentBox.x - 2 &&
        echo.y + ECHO_HEIGHT > presentBox.y - 100 &&
        echo.y < presentBox.y + presentBox.h + 2;
      if (!besideOrOn) {
        eventLog.push({ type: 'BOX_RELEASED', entityId: boxCfg.id, at: nextWorldTime });
      }
    }
  }

  // Latching plates (seen through whichever window covers them)
  for (const plate of level.pressurePlates ?? []) {
    if (plate.latch && mech.platePressed[plate.id] && !findEvent(eventLog, 'PLATE_LATCHED', plate.id)) {
      eventLog.push({ type: 'PLATE_LATCHED', entityId: plate.id, at: nextWorldTime });
    }
  }

  const checkpoint = level.checkpoint;
  if (checkpoint && rectsOverlap(echoRect, checkpoint) && !findEvent(eventLog, 'CHECKPOINT_REACHED', checkpoint.id)) {
    eventLog.push({ type: 'CHECKPOINT_REACHED', entityId: checkpoint.id, at: nextWorldTime });
  }

  const hitHazard = checkHazardHit(
    level,
    echo,
    echoRect,
    worlds,
    snapshot.worldAnchor,
    effectiveWindows,
    resolveTimeline
  );

  if (hitHazard) {
    echo.dead = true;
    echo.vx = 0;
    echo.vy = 0;
    echo.grounded = false;
    state.respawnTimer = PHYSICS.RESPAWN_DELAY;
  }

  // Win condition: SYNC CORE Portal (disappears once portalExpireSec elapses)
  const portalActive =
    (level.portalExpireSec === undefined || nextWorldTime < level.portalExpireSec) && mech.portalOpen;
  const portalHitbox: Rect = {
    x: level.portal.x + PHYSICS.PORTAL_INSET,
    y: level.portal.y + PHYSICS.PORTAL_INSET,
    w: Math.max(4, level.portal.w - PHYSICS.PORTAL_INSET * 2),
    h: Math.max(4, level.portal.h - PHYSICS.PORTAL_INSET * 2),
  };
  const levelCleared = portalActive && !echo.dead && rectsOverlap(echoRect, portalHitbox);

  const nextSnapshot: WorldSnapshot = {
    ...snapshot,
    worldTime: nextWorldTime,
    echo,
    eventLog,
    levelCleared,
    laserSequence,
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
    const activeWins = filterEffectiveWindows(level, windows);
    return {
      ...snapshot,
      activeTutorialId: resolveActiveTutorialId(level, snapshot, state, activeWins),
    };
  }

  return stepFixedTick(snapshot, level, input, windows, clampedDt, state, resolveTimeline, rng);
}
