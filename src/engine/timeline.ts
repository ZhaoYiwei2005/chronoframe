/**
 * [Person 2 — feat/engine]
 * Pure event-sourced timeline evaluator: evaluates bridges, levers, gates,
 * lasers, and moving platforms at any localT (worldTime + offset).
 */

import { LevelConfig, WorldEvent } from '../shared/types';

export interface EvaluatedWorld {
  localT: number;
  // TODO [P2]: Expand with solid rects, active lasers, bridge countdowns, and gate open ratios.
}

export function evaluateWorld(
  _level: LevelConfig,
  localT: number,
  _eventLog: WorldEvent[]
): EvaluatedWorld {
  return { localT };
}
