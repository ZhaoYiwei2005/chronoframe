/**
 * [Person 2 — feat/engine]
 * Level 5 mechanisms that depend on window positions or on the real (time-locked) clock:
 * pressure plates read through whichever window covers them, hatches, ladders that appear and
 * crumble, and a portal opened by a switch. Shared by physics (authority) and the renderer.
 */

import { LadderConfig, LevelConfig, TimelineMode, WorldEvent } from '../shared/types';
import type { EvaluatedWorld } from './timeline';

export type OwnerAt = (x: number, y: number) => TimelineMode;

export interface MechanismState {
  /** Plate pressed as seen through whichever window covers its centre right now. */
  platePressed: Record<string, boolean>;
  /** Which timeline each plate is read in right now. */
  plateOwner: Record<string, TimelineMode>;
  hatchOpen: Record<string, boolean>;
  activeLadders: LadderConfig[];
  portalOpen: boolean;
}

export function findEvent(
  eventLog: WorldEvent[],
  type: WorldEvent['type'],
  entityId: string
): WorldEvent | undefined {
  for (let i = eventLog.length - 1; i >= 0; i--) {
    const evt = eventLog[i];
    if (evt.type === type && evt.entityId === entityId) return evt;
  }
  return undefined;
}

/** Ladders that exist right now. Appearing ladders are time-locked (windows don't change them). */
export function getActiveLadders(
  level: LevelConfig,
  worldTime: number,
  eventLog: WorldEvent[]
): LadderConfig[] {
  return (level.ladders ?? []).filter((ladder) => {
    if (!ladder.appearOnSwitch) return true;
    const evt = findEvent(eventLog, 'SWITCH_HIT', ladder.appearOnSwitch);
    if (!evt || worldTime < evt.at) return false;
    return ladder.lifetimeSec === undefined || worldTime < evt.at + ladder.lifetimeSec;
  });
}

/** Seconds until an appearing ladder crumbles, or null if it never does / isn't up. */
export function ladderTimeLeft(
  ladder: LadderConfig,
  worldTime: number,
  eventLog: WorldEvent[]
): number | null {
  if (!ladder.appearOnSwitch || ladder.lifetimeSec === undefined) return null;
  const evt = findEvent(eventLog, 'SWITCH_HIT', ladder.appearOnSwitch);
  if (!evt) return null;
  const left = evt.at + ladder.lifetimeSec - worldTime;
  return left > 0 ? left : null;
}

export function resolveMechanisms(
  level: LevelConfig,
  worldTime: number,
  eventLog: WorldEvent[],
  worlds: Partial<Record<TimelineMode, EvaluatedWorld>>,
  ownerAt: OwnerAt
): MechanismState {
  const platePressed: Record<string, boolean> = {};
  const plateOwner: Record<string, TimelineMode> = {};
  for (const plate of level.pressurePlates ?? []) {
    const owner = ownerAt(plate.x + plate.w / 2, plate.y + plate.h / 2);
    const world = worlds[owner] ?? worlds.present;
    plateOwner[plate.id] = owner;
    platePressed[plate.id] = world?.plates.find((p) => p.id === plate.id)?.pressed ?? false;
  }

  const hatchOpen: Record<string, boolean> = {};
  for (const hatch of level.hatches ?? []) {
    let open = true;
    if (hatch.openWhilePlate) open = open && platePressed[hatch.openWhilePlate] === true;
    if (hatch.closeOnSwitch) {
      const evt = findEvent(eventLog, 'SWITCH_HIT', hatch.closeOnSwitch);
      open = open && !(evt && worldTime >= evt.at);
    }
    hatchOpen[hatch.id] = open;
  }

  let portalOpen = true;
  if (level.portalOpenOnSwitch) {
    const evt = findEvent(eventLog, 'SWITCH_HIT', level.portalOpenOnSwitch);
    portalOpen = !!evt && worldTime >= evt.at;
  }

  return {
    platePressed,
    plateOwner,
    hatchOpen,
    activeLadders: getActiveLadders(level, worldTime, eventLog),
    portalOpen,
  };
}
