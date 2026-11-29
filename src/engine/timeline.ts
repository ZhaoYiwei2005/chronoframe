/**
 * [Person 2 — feat/engine]
 * Pure event-sourced timeline evaluator: evaluates bridges, levers, gates,
 * lasers, and moving platforms at any localT (worldTime + offset).
 */

import { LevelConfig, QuantumZoneConfig, Rect, WorldEvent } from '../shared/types';
import { PHYSICS } from './constants';

export interface EvaluatedBridge extends Rect {
  id: string;
  crumbleDelay: number;
  state: 'intact' | 'crumbling' | 'crumbled';
  solid: boolean;
  touchedAt: number | null;
  crumbleRemaining: number | null;
}

export interface EvaluatedLever {
  id: string;
  x: number;
  y: number;
  targetGateId: string;
  pulled: boolean;
  pulledAt: number | null;
}

export interface EvaluatedGate extends Rect {
  id: string;
  chargeDuration: number;
  stayOpenDuration?: number;
  state: 'closed' | 'charging' | 'open';
  openRatio: number;
  solid: boolean;
  chargeRemaining: number | null;
}

export interface EvaluatedLaser {
  id: string;
  x: number;
  y: number;
  height: number;
  period: number;
  fireDuration: number;
  phaseOffset: number;
  state: 'idle' | 'warning' | 'firing';
  lethal: boolean;
  timeUntilFire: number;
  warningIntensity: number;
  fireProgress: number;
}

export interface EvaluatedMovingPlatform extends Rect {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  state: 'docked' | 'moving' | 'arrived';
  timeUntilDepart: number | null;
}

export interface EvaluatedLaserSlot {
  slotIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  active: boolean;
  safeIndicator: boolean;
}

export interface EvaluatedLaserSequence {
  id: string;
  /** 'idle': waiting for its start plate (all on). 'off': switched off for good. */
  phase: 'initial-lock' | 'move' | 'hold' | 'exit-open' | 'idle' | 'off';
  round: number;
  totalRounds: number;
  phaseRemainingSec: number;
  safeSlotIndex: number | null;
  slots: EvaluatedLaserSlot[];
}

export interface EvaluatedQuantumHazard extends Rect {
  zoneId: string;
  kind: 'skimmer' | 'strike';
  cycleIndex: number;
  branch: 'a' | 'b';
  phase: 'dropping' | 'active';
  visual: 'superposed' | 'collapsed-real' | 'collapsed-ghost';
  lethal: boolean;
  alpha: number;
  progress: number;
}

export interface EvaluatedBox extends Rect {
  id: string;
  state: 'pedestal' | 'carried' | 'onPlate' | 'rising' | 'docked';
  /** Top surface Echo can stand on (pedestal or sitting on its plate). */
  solid: boolean;
}

export interface EvaluatedPlate extends Rect {
  id: string;
  pressed: boolean;
}

export interface EvaluatedPlateLaser {
  id: string;
  x: number;
  y: number;
  height: number;
  lethal: boolean;
  color?: string;
}

export interface EvaluatedWorld {
  localT: number;
  platforms: Array<Rect & { id: string }>;
  spikes: Array<Rect & { id: string }>;
  bridges: EvaluatedBridge[];
  levers: EvaluatedLever[];
  gates: EvaluatedGate[];
  lasers: EvaluatedLaser[];
  movingPlatforms: EvaluatedMovingPlatform[];
  laserSequences: EvaluatedLaserSequence[];
  quantumHazards: EvaluatedQuantumHazard[];
  box: EvaluatedBox | null;
  plates: EvaluatedPlate[];
  plateLasers: EvaluatedPlateLaser[];
}

function findLatestEvent(
  eventLog: WorldEvent[],
  type: WorldEvent['type'],
  entityId: string
): WorldEvent | undefined {
  for (let i = eventLog.length - 1; i >= 0; i--) {
    const evt = eventLog[i];
    if (evt.type === type && evt.entityId === entityId) {
      return evt;
    }
  }
  return undefined;
}

function findLatestLeverEventForGate(
  level: LevelConfig,
  eventLog: WorldEvent[],
  gateId: string
): WorldEvent | undefined {
  let latest: WorldEvent | undefined;
  for (const lever of level.levers) {
    if (lever.targetGateId !== gateId) continue;
    const evt = findLatestEvent(eventLog, 'LEVER_PULLED', lever.id);
    if (evt && (!latest || evt.at > latest.at)) {
      latest = evt;
    }
  }
  return latest;
}

function positiveMod(value: number, period: number): number {
  if (period <= 0) return 0;
  return ((value % period) + period) % period;
}

function findObservedPair(
  eventLog: WorldEvent[],
  zoneId: string,
  cycleIndex: number
): Extract<WorldEvent, { type: 'PAIR_OBSERVED' }> | undefined {
  for (let i = eventLog.length - 1; i >= 0; i--) {
    const evt = eventLog[i];
    if (evt.type === 'PAIR_OBSERVED' && evt.entityId === zoneId && evt.cycleIndex === cycleIndex) {
      return evt;
    }
  }
  return undefined;
}

export function findObservableQuantumPair(
  zone: QuantumZoneConfig,
  futureLocalT: number,
  eventLog: WorldEvent[]
): { cycleIndex: number; remainingSec: number } | null {
  if (zone.period <= 0) return null;

  if (zone.kind === 'skimmer') {
    const launchX = zone.launchX ?? zone.x + zone.w - 10;
    const endX = zone.endX ?? zone.x;
    const speed = zone.speed ?? 280;
    const travel = Math.abs(launchX - endX) / Math.max(1, speed);
    const k = Math.floor((futureLocalT - zone.firstAt) / zone.period);
    for (const cand of [k, k + 1]) {
      if (cand < 0) continue;
      const start = zone.firstAt + cand * zone.period;
      const elapsed = futureLocalT - start;
      const remaining = travel - elapsed;
      if (elapsed >= 0 && remaining >= 0.25 && !findObservedPair(eventLog, zone.id, cand)) {
        return { cycleIndex: cand, remainingSec: remaining };
      }
    }
    return null;
  }

  const dropDuration = zone.dropDuration ?? 0.25;
  const blastDuration = zone.blastDuration ?? 1.5;
  const k = Math.floor((futureLocalT - (zone.firstAt - dropDuration)) / zone.period);
  for (const cand of [k, k + 1]) {
    if (cand < 0) continue;
    const strikeAt = zone.firstAt + cand * zone.period;
    const start = strikeAt - dropDuration;
    const end = strikeAt + blastDuration;
    const remaining = end - futureLocalT;
    if (futureLocalT >= start && remaining >= 0.35 && !findObservedPair(eventLog, zone.id, cand)) {
      return { cycleIndex: cand, remainingSec: remaining };
    }
  }
  return null;
}

export interface EvaluateWorldOptions {
  laserSequence?: number[];
  isFutureView?: boolean;
  worldTime?: number;
}

export function evaluateWorld(
  level: LevelConfig,
  localT: number,
  eventLog: WorldEvent[],
  options: EvaluateWorldOptions = {}
): EvaluatedWorld {
  const bridges: EvaluatedBridge[] = level.brittleBridges.map((bridge) => {
    const touchedEvent = findLatestEvent(eventLog, 'BRIDGE_TOUCHED', bridge.id);
    if (!touchedEvent) {
      return {
        ...bridge,
        state: 'intact',
        solid: true,
        touchedAt: null,
        crumbleRemaining: null,
      };
    }

    const crumbleAt = touchedEvent.at + bridge.crumbleDelay;
    const remaining = crumbleAt - localT;

    if (remaining <= 0) {
      return {
        ...bridge,
        state: 'crumbled',
        solid: false,
        touchedAt: touchedEvent.at,
        crumbleRemaining: 0,
      };
    }

    return {
      ...bridge,
      state: localT >= touchedEvent.at ? 'crumbling' : 'intact',
      solid: true,
      touchedAt: touchedEvent.at,
      crumbleRemaining: remaining,
    };
  });

  const levers: EvaluatedLever[] = level.levers.map((lever) => {
    const pulledEvent = findLatestEvent(eventLog, 'LEVER_PULLED', lever.id);
    return {
      ...lever,
      pulled: pulledEvent !== undefined && localT >= pulledEvent.at,
      pulledAt: pulledEvent ? pulledEvent.at : null,
    };
  });

  const gates: EvaluatedGate[] = level.gates.map((gate) => {
    const pulledEvent = findLatestLeverEventForGate(level, eventLog, gate.id);
    if (!pulledEvent || localT < pulledEvent.at) {
      return {
        ...gate,
        state: 'closed',
        openRatio: 0,
        solid: true,
        chargeRemaining: null,
      };
    }

    const elapsed = localT - pulledEvent.at;
    if (elapsed < gate.chargeDuration) {
      const openRatio =
        gate.chargeDuration > 0 ? Math.max(0, Math.min(1, elapsed / gate.chargeDuration)) : 1;
      return {
        ...gate,
        state: 'charging',
        openRatio,
        solid: openRatio < PHYSICS.GATE_OPEN_COLLISION_RATIO,
        chargeRemaining: gate.chargeDuration - elapsed,
      };
    }

    if (
      gate.stayOpenDuration === undefined ||
      elapsed < gate.chargeDuration + gate.stayOpenDuration
    ) {
      return {
        ...gate,
        state: 'open',
        openRatio: 1,
        solid: false,
        chargeRemaining: 0,
      };
    }

    return {
      ...gate,
      state: 'closed',
      openRatio: 0,
      solid: true,
      chargeRemaining: null,
    };
  });

  const lasers: EvaluatedLaser[] = level.lasers.map((laser) => {
    const cycleT = positiveMod(localT + laser.phaseOffset, laser.period);
    const warningWindow = Math.min(2.0, Math.max(0, laser.period - laser.fireDuration));

    if (cycleT < laser.fireDuration) {
      return {
        ...laser,
        state: 'firing',
        lethal: true,
        timeUntilFire: 0,
        warningIntensity: 1,
        fireProgress: laser.fireDuration > 0 ? cycleT / laser.fireDuration : 1,
      };
    }

    const timeUntilFire = laser.period - cycleT;
    if (warningWindow > 0 && timeUntilFire <= warningWindow) {
      return {
        ...laser,
        state: 'warning',
        lethal: false,
        timeUntilFire,
        warningIntensity: 1 - timeUntilFire / warningWindow,
        fireProgress: 0,
      };
    }

    return {
      ...laser,
      state: 'idle',
      lethal: false,
      timeUntilFire,
      warningIntensity: 0,
      fireProgress: 0,
    };
  });

  const isFutureView = options.isFutureView === true;
  const presentTime = options.worldTime ?? localT;
  const box = evaluateBox(level, localT, eventLog);
  const plates: EvaluatedPlate[] = (level.pressurePlates ?? []).map((plate) => ({
    id: plate.id,
    x: plate.x,
    y: plate.y,
    w: plate.w,
    h: plate.h,
    pressed:
      box !== null &&
      box.state === plate.pressedWhenBox &&
      box.x < plate.x + plate.w &&
      box.x + box.w > plate.x,
  }));
  const plateLasers: EvaluatedPlateLaser[] = (level.plateLasers ?? []).map((laser) => {
    const latch = findLatestEvent(eventLog, 'PLATE_LATCHED', laser.offOnPlate);
    return {
      id: laser.id,
      x: laser.x,
      y: laser.y,
      height: laser.height,
      color: laser.color,
      lethal: !(latch && localT >= latch.at),
    };
  });

  return {
    localT,
    platforms: level.platforms,
    spikes: level.spikes,
    bridges,
    levers,
    gates,
    lasers,
    movingPlatforms: evaluateMovingPlatforms(level, localT, eventLog),
    laserSequences: evaluateLaserSequences(level, localT, options.laserSequence ?? [1, 2, 3, 4], eventLog),
    quantumHazards: evaluateQuantumHazards(level, localT, eventLog, isFutureView, presentTime),
    box,
    plates,
    plateLasers,
  };
}

/** Balloon box: pedestal -> carried by Echo -> on its plate -> floats up -> docked at the ceiling. */
function evaluateBox(level: LevelConfig, localT: number, eventLog: WorldEvent[]): EvaluatedBox | null {
  const cfg = level.balloonBox;
  if (!cfg) return null;
  const base = { id: cfg.id, w: cfg.size, h: cfg.size };
  const picked = findLatestEvent(eventLog, 'BOX_PICKED', cfg.id);
  if (!picked || localT < picked.at) {
    return { ...base, x: cfg.x, y: cfg.y, state: 'pedestal', solid: true };
  }
  const dropped = findLatestEvent(eventLog, 'BOX_DROPPED', cfg.id);
  if (!dropped || dropped.at < picked.at || localT < dropped.at) {
    return { ...base, x: cfg.x, y: cfg.y, state: 'carried', solid: false };
  }
  const plate = level.pressurePlates?.find((p) => p.id === cfg.dropPlateId);
  const plateX = plate ? plate.x + plate.w / 2 - cfg.size / 2 : cfg.x;
  const plateY = plate ? plate.y + plate.h - cfg.size : cfg.y;
  const released = findLatestEvent(eventLog, 'BOX_RELEASED', cfg.id);
  if (!released || released.at < dropped.at || localT < released.at) {
    return { ...base, x: plateX, y: plateY, state: 'onPlate', solid: true };
  }
  const y = plateY - cfg.riseSpeed * (localT - released.at);
  if (y <= cfg.dockY) {
    return { ...base, x: plateX, y: cfg.dockY, state: 'docked', solid: false };
  }
  return { ...base, x: plateX, y, state: 'rising', solid: false };
}

function evaluateMovingPlatforms(
  level: LevelConfig,
  localT: number,
  eventLog: WorldEvent[] = []
): EvaluatedMovingPlatform[] {
  return (level.movingPlatforms ?? []).map((mp) => {
    if (mp.mode === 'oneway' && (mp.startOnSwitch || mp.returnOnSwitch)) {
      return evaluateSwitchedPlatform(mp, localT, eventLog);
    }
    if (mp.mode === 'oneway') {
      const departAt = mp.departAt ?? 0;
      const dist = Math.hypot(mp.x2 - mp.x1, mp.y2 - mp.y1);
      const travelDuration =
        mp.speed && mp.speed > 0
          ? dist / mp.speed
          : mp.period && mp.period > 0
            ? mp.period
            : 1;

      if (localT <= departAt) {
        return {
          id: mp.id,
          x: mp.x1,
          y: mp.y1,
          w: mp.w,
          h: mp.h,
          x1: mp.x1,
          y1: mp.y1,
          x2: mp.x2,
          y2: mp.y2,
          state: 'docked',
          timeUntilDepart: departAt - localT,
        };
      }

      if (travelDuration <= 0 || localT >= departAt + travelDuration) {
        return {
          id: mp.id,
          x: mp.x2,
          y: mp.y2,
          w: mp.w,
          h: mp.h,
          x1: mp.x1,
          y1: mp.y1,
          x2: mp.x2,
          y2: mp.y2,
          state: 'arrived',
          timeUntilDepart: 0,
        };
      }

      const t = (localT - departAt) / travelDuration;
      return {
        id: mp.id,
        x: mp.x1 + (mp.x2 - mp.x1) * t,
        y: mp.y1 + (mp.y2 - mp.y1) * t,
        w: mp.w,
        h: mp.h,
        x1: mp.x1,
        y1: mp.y1,
        x2: mp.x2,
        y2: mp.y2,
        state: 'moving',
        timeUntilDepart: 0,
      };
    }

    const period = mp.period && mp.period > 0 ? mp.period : 1;
    const phase = positiveMod(localT, period) / period;
    const t = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
    return {
      id: mp.id,
      x: mp.x1 + (mp.x2 - mp.x1) * t,
      y: mp.y1 + (mp.y2 - mp.y1) * t,
      w: mp.w,
      h: mp.h,
      x1: mp.x1,
      y1: mp.y1,
      x2: mp.x2,
      y2: mp.y2,
      state: 'moving',
      timeUntilDepart: null,
    };
  });
}

/** One-way platform that departs when a switch is hit and may be sent back by another switch. */
function evaluateSwitchedPlatform(
  mp: NonNullable<LevelConfig['movingPlatforms']>[number],
  localT: number,
  eventLog: WorldEvent[]
): EvaluatedMovingPlatform {
  const base = { id: mp.id, w: mp.w, h: mp.h, x1: mp.x1, y1: mp.y1, x2: mp.x2, y2: mp.y2 };
  const dist = Math.hypot(mp.x2 - mp.x1, mp.y2 - mp.y1);
  const speed = mp.speed && mp.speed > 0 ? mp.speed : 40;
  const startEvt = mp.startOnSwitch
    ? findLatestEvent(eventLog, 'SWITCH_HIT', mp.startOnSwitch)
    : undefined;
  const departAt = mp.startOnSwitch ? (startEvt ? startEvt.at : null) : mp.departAt ?? 0;

  const forwardProgress = (t: number): number => {
    if (departAt === null || t <= departAt || dist <= 0) return 0;
    return Math.min(1, ((t - departAt) * speed) / dist);
  };

  const returnEvt = mp.returnOnSwitch
    ? findLatestEvent(eventLog, 'SWITCH_HIT', mp.returnOnSwitch)
    : undefined;
  if (returnEvt && localT >= returnEvt.at) {
    const p0 = forwardProgress(returnEvt.at);
    const backSpeed = mp.returnSpeed && mp.returnSpeed > 0 ? mp.returnSpeed : speed;
    const backDist = p0 * dist;
    const back = backDist > 0 ? Math.min(1, ((localT - returnEvt.at) * backSpeed) / backDist) : 1;
    const p = p0 * (1 - back);
    return {
      ...base,
      x: mp.x1 + (mp.x2 - mp.x1) * p,
      y: mp.y1 + (mp.y2 - mp.y1) * p,
      state: back >= 1 ? 'docked' : 'moving',
      timeUntilDepart: null,
    };
  }

  const p = forwardProgress(localT);
  return {
    ...base,
    x: mp.x1 + (mp.x2 - mp.x1) * p,
    y: mp.y1 + (mp.y2 - mp.y1) * p,
    state: p <= 0 ? 'docked' : p >= 1 ? 'arrived' : 'moving',
    timeUntilDepart: null,
  };
}

function evaluateLaserSequences(
  level: LevelConfig,
  localT: number,
  sequence: number[],
  eventLog: WorldEvent[] = []
): EvaluatedLaserSequence[] {
  return (level.laserSequences ?? []).map((seq) => {
    const totalRounds = Math.max(1, seq.rounds);
    const middleStart = 1;
    const exitSlot = seq.slotCount - 1;
    const middleEnd = Math.max(middleStart, exitSlot - 1);
    const middleCount = Math.max(1, middleEnd - middleStart + 1);
    const cycleLen = seq.moveSec + seq.holdSec;
    const firstMove = seq.firstMoveSec ?? seq.moveSec;
    const firstCycle = firstMove + seq.holdSec;

    let phase: EvaluatedLaserSequence['phase'] = 'initial-lock';
    let round = 1;
    let phaseRemainingSec = 0;
    let safeSlotIndex: number | null = null;
    const activeFlags: boolean[] = Array(seq.slotCount).fill(true);

    // Event-driven banks: wait for the start plate, and switch off for good on the off switch.
    const offEvt = seq.offOnSwitch ? findLatestEvent(eventLog, 'SWITCH_HIT', seq.offOnSwitch) : undefined;
    const startEvt = seq.startOnPlate
      ? findLatestEvent(eventLog, 'PLATE_LATCHED', seq.startOnPlate)
      : undefined;
    const seqT = seq.startOnPlate ? (startEvt ? localT - startEvt.at : null) : localT;

    if (offEvt && localT >= offEvt.at) {
      phase = 'off';
      activeFlags.fill(false);
    } else if (seqT === null || seqT < 0) {
      phase = 'idle';
    } else if (seqT < seq.initialLockSec) {
      phase = 'initial-lock';
      round = 1;
      phaseRemainingSec = Math.max(0, seq.initialLockSec - seqT);
    } else {
      const tAfterInit = seqT - seq.initialLockSec;
      const roundIdx =
        tAfterInit < firstCycle ? 0 : 1 + Math.floor((tAfterInit - firstCycle) / cycleLen);
      const roundStart = roundIdx === 0 ? 0 : firstCycle + (roundIdx - 1) * cycleLen;
      const moveLen = roundIdx === 0 ? firstMove : seq.moveSec;

      if (roundIdx >= totalRounds - 1) {
        round = totalRounds;
        const finalStart = totalRounds <= 1 ? 0 : firstCycle + (totalRounds - 2) * cycleLen;
        const tFinal = tAfterInit - finalStart;
        const finalMove = totalRounds <= 1 ? firstMove : seq.moveSec;
        safeSlotIndex = exitSlot;
        if (tFinal < finalMove) {
          phase = 'move';
          phaseRemainingSec = Math.max(0, finalMove - tFinal);
          // Laser 1 stays locked; middle 3 + Exit 5 open so Echo can exit
          for (let i = 0; i < seq.slotCount; i++) {
            activeFlags[i] = i < middleStart;
          }
        } else {
          phase = 'exit-open';
          phaseRemainingSec = 0;
          for (let i = 0; i < seq.slotCount; i++) {
            activeFlags[i] = i !== exitSlot;
          }
        }
      } else {
        round = roundIdx + 1;
        const inCycle = tAfterInit - roundStart;
        const thisCycleLen = moveLen + seq.holdSec;
        const fallbackSafe = middleStart + (roundIdx % middleCount);
        const rawSafe = sequence[roundIdx] ?? fallbackSafe;
        const safe = Math.max(middleStart, Math.min(middleEnd, rawSafe));

        if (inCycle < moveLen) {
          phase = 'move';
          phaseRemainingSec = Math.max(0, moveLen - inCycle);
          safeSlotIndex = null;
          // Round 1 opens Laser 1 + middle 3 so Echo can enter; Rounds 2..3 keep Laser 1 & Laser 5 locked
          const moveStartSlot = roundIdx === 0 ? 0 : middleStart;
          for (let i = 0; i < seq.slotCount; i++) {
            activeFlags[i] = i < moveStartSlot || i >= exitSlot;
          }
        } else {
          phase = 'hold';
          phaseRemainingSec = Math.max(0, thisCycleLen - inCycle);
          safeSlotIndex = safe;
          // Lasers 1 & 5 stay ON, plus 2 of the middle 3 ON -> 4 ON, 1 middle slot OFF
          for (let i = 0; i < seq.slotCount; i++) {
            activeFlags[i] = i !== safe;
          }
        }
      }
    }

    const slots: EvaluatedLaserSlot[] = [];
    for (let i = 0; i < seq.slotCount; i++) {
      const active = activeFlags[i];
      const safeIndicator =
        !active &&
        ((phase === 'hold' && i === safeSlotIndex) ||
          ((phase === 'move' || phase === 'exit-open') && round === totalRounds && i === exitSlot));
      slots.push({
        slotIndex: i,
        x: seq.x + i * seq.slotWidth,
        y: seq.y,
        w: seq.slotWidth,
        h: seq.height,
        active,
        safeIndicator,
      });
    }

    return {
      id: seq.id,
      phase,
      round,
      totalRounds,
      phaseRemainingSec,
      safeSlotIndex,
      slots,
    };
  });
}

function resolveQuantumBranchState(
  obs: Extract<WorldEvent, { type: 'PAIR_OBSERVED' }> | undefined,
  branch: 'a' | 'b',
  canKill: boolean,
  isFutureView: boolean,
  presentTime: number
): { visual: EvaluatedQuantumHazard['visual']; lethal: boolean; alpha: number } | null {
  if (!obs) {
    return { visual: 'superposed', lethal: canKill, alpha: 0.55 };
  }
  const isReal = obs.outcome === branch;
  const lethal = canKill && isReal;
  if (!isFutureView) {
    return { visual: 'superposed', lethal, alpha: 0.55 };
  }
  if (isReal) {
    return { visual: 'collapsed-real', lethal, alpha: 1 };
  }
  const fadeElapsed = Math.max(0, presentTime - obs.at);
  const fade = Math.max(0, 1 - fadeElapsed / 0.3);
  if (fade <= 0) return null;
  return { visual: 'collapsed-ghost', lethal, alpha: 0.55 * fade };
}

function evaluateQuantumHazards(
  level: LevelConfig,
  localT: number,
  eventLog: WorldEvent[],
  isFutureView: boolean,
  presentTime: number
): EvaluatedQuantumHazard[] {
  const hazards: EvaluatedQuantumHazard[] = [];

  for (const zone of level.quantumZones ?? []) {
    if (zone.period <= 0) continue;

    if (zone.kind === 'skimmer') {
      const launchX = zone.launchX ?? zone.x + zone.w - 10;
      const endX = zone.endX ?? zone.x;
      const speed = zone.speed ?? 280;
      const mw = zone.missileWidth ?? 26;
      const mh = zone.missileHeight ?? 12;
      const lowY = zone.lowY ?? 302;
      const highY = zone.highY ?? 244;
      const travel = Math.abs(launchX - endX) / Math.max(1, speed);
      const dir = endX <= launchX ? -1 : 1;

      const approxK = Math.floor((localT - zone.firstAt) / zone.period);
      for (const cand of [approxK - 1, approxK, approxK + 1]) {
        if (cand < 0) continue;
        const start = zone.firstAt + cand * zone.period;
        const elapsed = localT - start;
        if (elapsed < 0 || elapsed >= travel) continue;

        const x = launchX + dir * speed * elapsed;
        const obs = findObservedPair(eventLog, zone.id, cand);

        for (const [branch, y] of [
          ['a', lowY],
          ['b', highY],
        ] as const) {
          const resolved = resolveQuantumBranchState(obs, branch, true, isFutureView, presentTime);
          if (!resolved) continue;
          hazards.push({
            zoneId: zone.id,
            kind: 'skimmer',
            cycleIndex: cand,
            branch,
            phase: 'active',
            ...resolved,
            progress: travel > 0 ? elapsed / travel : 1,
            x,
            y,
            w: mw,
            h: mh,
          });
        }
      }
    } else {
      const dropDuration = zone.dropDuration ?? 0.25;
      const blastDuration = zone.blastDuration ?? 1.5;
      const topY = zone.topY ?? 140;
      const floorY = zone.floorY ?? 320;
      const spotA = zone.spotA ?? { x: zone.x, w: zone.w / 2 };
      const spotB = zone.spotB ?? { x: zone.x + zone.w / 2, w: zone.w / 2 };

      const approxK = Math.floor((localT - (zone.firstAt - dropDuration)) / zone.period);
      for (const cand of [approxK - 1, approxK, approxK + 1]) {
        if (cand < 0) continue;
        const strikeAt = zone.firstAt + cand * zone.period;
        const elapsed = localT - strikeAt;
        if (elapsed < -dropDuration || elapsed >= blastDuration) continue;

        const isDropping = elapsed < 0;
        const phase: EvaluatedQuantumHazard['phase'] = isDropping ? 'dropping' : 'active';
        const progress = isDropping
          ? (elapsed + dropDuration) / Math.max(0.01, dropDuration)
          : elapsed / Math.max(0.01, blastDuration);
        const obs = findObservedPair(eventLog, zone.id, cand);

        for (const [branch, spot] of [
          ['a', spotA],
          ['b', spotB],
        ] as const) {
          const resolved = resolveQuantumBranchState(
            obs,
            branch,
            !isDropping,
            isFutureView,
            presentTime
          );
          if (!resolved) continue;
          if (isDropping) {
            hazards.push({
              zoneId: zone.id,
              kind: 'strike',
              cycleIndex: cand,
              branch,
              phase,
              ...resolved,
              lethal: false,
              progress,
              x: spot.x + spot.w / 2 - 4,
              y: topY + (floorY - topY - 18) * progress,
              w: 8,
              h: 18,
            });
          } else {
            hazards.push({
              zoneId: zone.id,
              kind: 'strike',
              cycleIndex: cand,
              branch,
              phase,
              ...resolved,
              progress,
              x: spot.x + 2,
              y: topY,
              w: spot.w - 4,
              h: floorY - topY,
            });
          }
        }
      }
    }
  }

  return hazards;
}
