/**
 * [Person 3 — feat/levels]
 * Central level registry — add new levels here in 1 line.
 */

import { LevelConfig } from '../shared/types';
import { level1 } from './level1';
import { level2 } from './level2';
import { level3 } from './level3';

export const LEVELS: LevelConfig[] = [level1, level2, level3];

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((lvl) => lvl.id === id) ?? LEVELS[0];
}
