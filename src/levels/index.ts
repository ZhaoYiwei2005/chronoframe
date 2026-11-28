/**
 * [Person 3 — feat/levels]
 * Central level registry — add new levels here in 1 line.
 */

import { LevelConfig } from '../shared/types';
import { level1 } from './level1';

export const LEVELS: LevelConfig[] = [level1];

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((lvl) => lvl.id === id) ?? LEVELS[0];
}
