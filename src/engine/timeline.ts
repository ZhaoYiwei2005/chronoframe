/**
 * [Person 2 — feat/engine]
 * Pure event-sourced timeline evaluator: evaluates bridges, levers, gates,
 * lasers, and moving platforms at any localT (worldTime + offset).
 */

import { LevelConfig, Rect, TimelineMode, WorldEvent } from '../shared/types';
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
  futureOnly?: boolean;
  state: 'idle' | 'warning' | 'firing';
  lethal: boolean;
  timeUntilFire: number;
  warningIntensity: number;
  fireProgress: number;
}

export interface EvaluatedMovingPlatform extends Rect {
  id: string;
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

export function evaluateWorld(
  level: LevelConfig,
  localT: number,
  eventLog: WorldEvent[],
  mode?: TimelineMode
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
    if (laser.futureOnly && mode !== 'future') {
      return {
        ...laser,
        state: 'firing',
        lethal: true,
        timeUntilFire: 0,
        warningIntensity: 1,
        fireProgress: 0.5,
      };
    }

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

  const movingPlatforms: EvaluatedMovingPlatform[] = (level.movingPlatforms ?? []).map((mp) => {
    const phase = positiveMod(localT, mp.period) / (mp.period || 1);
    const t = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
    return {
      id: mp.id,
      x: mp.x1 + (mp.x2 - mp.x1) * t,
      y: mp.y1 + (mp.y2 - mp.y1) * t,
      w: mp.w,
      h: mp.h,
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
    movingPlatforms,
  };
}
