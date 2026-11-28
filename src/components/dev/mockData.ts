/**
 * [Person 4 — feat/ui-story] DEV ONLY.
 * Fake sync/engine data so the UI can be built before P1/P2 land.
 * Enabled by adding ?mock to the URL, e.g. /?mode=present&mock
 */

import type { LevelConfig, TimelineMode } from '../../shared/types';
import type { WindowBounds, WorldSnapshot } from '../../shared/protocol';
import type { LaunchResult } from '../../sync/windowManager';
import { LEVELS } from '../../levels';

export const isMockMode: boolean = new URLSearchParams(window.location.search).has('mock');

const firstLevel = LEVELS[0];
if (!firstLevel) throw new Error('No levels registered in src/levels/index.ts');
export const MOCK_LEVEL: LevelConfig = firstLevel;

export function mockSnapshot(overrides: Partial<WorldSnapshot> = {}): WorldSnapshot {
  return {
    levelId: MOCK_LEVEL.id,
    worldTime: 0,
    echo: { x: MOCK_LEVEL.spawn.x, y: MOCK_LEVEL.spawn.y, vx: 0, vy: 0, facing: 1, grounded: true, dead: false },
    eventLog: [],
    activeTutorialId: MOCK_LEVEL.tutorialSteps?.[0]?.id ?? null,
    levelCleared: false,
    worldAnchor: { ...MOCK_LEVEL.worldOrigin },
    ...overrides,
  };
}

export function mockBounds(mode: TimelineMode, overrides: Partial<WindowBounds> = {}): WindowBounds {
  return {
    mode,
    viewportX: 0,
    viewportY: 0,
    width: 720,
    height: 480,
    focusedAt: 0,
    aliveAt: performance.now(),
    ...overrides,
  };
}

/** Typical first visit in Chrome: only the first popup gets through. */
export const MOCK_LAUNCH_BLOCKED: LaunchResult = { opened: ['present'], blocked: ['past', 'future'] };
export const MOCK_LAUNCH_OK: LaunchResult = { opened: ['present', 'past', 'future'], blocked: [] };
