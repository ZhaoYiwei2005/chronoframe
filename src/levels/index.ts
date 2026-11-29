/**
 * [Person 3 — feat/levels]
 * Central level registry — add new levels here in 1 line.
 */

import { LevelConfig } from '../shared/types';
import { level0 } from './level0';
import { level1 } from './level1';
import { level2 } from './level2';
import { level3 } from './level3';
import { level4 } from './level4';
import { level5 } from './level5';

export const LEVELS: LevelConfig[] = [level0, level1, level2, level3, level4, level5];

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((lvl) => lvl.id === id) ?? LEVELS[0];
}
