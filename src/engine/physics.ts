/**
 * [Person 2 — feat/engine]
 * Fixed-timestep Echo physics, overlap-aware collision queries,
 * eventLog mutations, hazard respawn, and portal detection.
 */

import { LevelConfig } from '../shared/types';
import { InputState, WindowBounds, WorldSnapshot } from '../shared/protocol';
import { TimelineMode } from '../shared/types';

export function stepPhysics(
  snapshot: WorldSnapshot,
  _level: LevelConfig,
  _input: InputState,
  _windows: Partial<Record<TimelineMode, WindowBounds>>,
  dt: number
): WorldSnapshot {
  // TODO [P2]: Advance Echo physics using resolveTimelineAt() + evaluateWorld().
  return {
    ...snapshot,
    worldTime: snapshot.worldTime + dt,
  };
}
