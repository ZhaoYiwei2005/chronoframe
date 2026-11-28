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

export interface EvaluatedWorld {
  localT: number;
  platforms: Array<Rect & { id: string }>;
  spikes: Array<Rect & { id: string }>;
  bridges: EvaluatedBridge[];
  levers: EvaluatedLever[];
  gates: EvaluatedGate[];
  lasers: EvaluatedLaser[];
  movingPlatforms: EvaluatedMovingPlatform[];
  quantumHazards: EvaluatedQuantumHazard[];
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

  const movingPlatforms: EvaluatedMovingPlatform[] = (level.movingPlatforms ?? []).map((mp) => {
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

  const quantumHazards: EvaluatedQuantumHazard[] = [];
  const isFutureView = options.isFutureView === true;
  const presentTime = options.worldTime ?? localT;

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
          let visual: EvaluatedQuantumHazard['visual'] = 'superposed';
          let lethal = true;
          let alpha = 0.55;

          if (obs) {
            const isReal = obs.outcome === branch;
            lethal = isReal;
            if (isFutureView) {
              if (isReal) {
                visual = 'collapsed-real';
                alpha = 1;
              } else {
                const fadeElapsed = Math.max(0, presentTime - obs.at);
                const fade = Math.max(0, 1 - fadeElapsed / 0.3);
                if (fade <= 0) continue;
                visual = 'collapsed-ghost';
                alpha = 0.55 * fade;
              }
            }
          }

          quantumHazards.push({
            zoneId: zone.id,
            kind: 'skimmer',
            cycleIndex: cand,
            branch,
            phase: 'active',
            visual,
            lethal,
            alpha,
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
          let visual: EvaluatedQuantumHazard['visual'] = 'superposed';
          let lethal = !isDropping;
          let alpha = 0.55;

          if (obs) {
            const isReal = obs.outcome === branch;
            lethal = !isDropping && isReal;
            if (isFutureView) {
              if (isReal) {
                visual = 'collapsed-real';
                alpha = 1;
              } else {
                const fadeElapsed = Math.max(0, presentTime - obs.at);
                const fade = Math.max(0, 1 - fadeElapsed / 0.3);
                if (fade <= 0) continue;
                visual = 'collapsed-ghost';
                alpha = 0.55 * fade;
              }
            }
          }

          if (isDropping) {
            const boltY = topY + (floorY - topY - 18) * progress;
            quantumHazards.push({
              zoneId: zone.id,
              kind: 'strike',
              cycleIndex: cand,
              branch,
              phase,
              visual,
              lethal: false,
              alpha,
              progress,
              x: spot.x + spot.w / 2 - 4,
              y: boltY,
              w: 8,
              h: 18,
            });
          } else {
            quantumHazards.push({
              zoneId: zone.id,
              kind: 'strike',
              cycleIndex: cand,
              branch,
              phase,
              visual,
              lethal,
              alpha,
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

  return {
    localT,
    platforms: level.platforms,
    spikes: level.spikes,
    bridges,
    levers,
    gates,
    lasers,
    movingPlatforms,
    quantumHazards,
  };
}
