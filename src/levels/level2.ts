/**
 * [Person 3 — feat/levels]
 * Level 2: "Missed Ride" — a departing shuttle requires dragging a compact
 * PAST (-3.0s) window over the dock and keeping pace across the spike pit.
 */

import { LevelConfig } from '../shared/types';

export const level2: LevelConfig = {
  id: 'level-2',
  name: 'LEVEL 02: MISSED RIDE',
  worldOrigin: { x: 0, y: 0 },
  worldWidth: 720,
  worldHeight: 480,
  spawn: { x: 10, y: 280 },
  portal: { x: 670, y: 242, w: 36, h: 78 },
  portalExpireSec: 4.8,
  windows: {
    present: { offsetSec: 0.0, width: 720, height: 480 },
    past: { offsetSec: -3.0, width: 260, height: 260 },
    future: { offsetSec: 2.0, width: 340, height: 380 },
  },
  platforms: [
    { id: 'left-ledge', x: 0, y: 320, w: 120, h: 160 },
    { id: 'right-ledge', x: 635, y: 320, w: 85, h: 160 },
  ],
  spikes: [
    { id: 'pit-spikes', x: 120, y: 375, w: 515, h: 25 },
  ],
  brittleBridges: [],
  levers: [],
  gates: [],
  lasers: [],
  movingPlatforms: [
    {
      id: 'ride-1',
      x1: 125,
      y1: 320,
      x2: 545,
      y2: 320,
      w: 90,
      h: 16,
      mode: 'oneway',
      departAt: 0.0,
      speed: 80,
    },
  ],
  tutorialSteps: [
    {
      id: 'l2-tut-1',
      trigger: 'START',
      message: 'The ride left the instant you spawned! Drag PAST (-3.0s) over the dock to catch it.',
      highlightWindow: 'past',
    },
    {
      id: 'l2-tut-2',
      trigger: 'PAST_OVER_DOCK',
      message: 'The ride is still docked in the Past! Move Echo right and hop onto it.',
      highlightWindow: 'past',
    },
    {
      id: 'l2-tut-3',
      trigger: 'ON_MOVING_PLATFORM',
      message: 'Hold on! Drag PAST along with the ride as it crosses the pit.',
      highlightWindow: 'past',
    },
    {
      id: 'l2-tut-4',
      trigger: 'CROSSED_PIT',
      message: 'Across the pit! Walk right into SYNC CORE.',
    },
    {
      id: 'l2-tut-5',
      trigger: 'LEVEL_COMPLETE',
      message: 'LEVEL 02 SYNCED! Missed ride caught across timelines.',
    },
  ],
};
