/**
 * [Person 3 — feat/levels]
 * Level 1: "Broken Bridge" + interactive tutorial triggers.
 */

import { LevelConfig } from '../shared/types';

export const level1: LevelConfig = {
  id: 'level-1',
  name: 'LEVEL 01: BROKEN BRIDGE',
  worldOrigin: { x: 0, y: 0 },
  worldWidth: 720,
  worldHeight: 480,
  spawn: { x: 55, y: 280 },
  portal: { x: 650, y: 242, w: 36, h: 78 },
  platforms: [
    { id: 'left-ledge', x: 0, y: 320, w: 150, h: 160 },
    { id: 'middle-ledge', x: 405, y: 320, w: 90, h: 160 },
    { id: 'right-ledge', x: 540, y: 320, w: 180, h: 160 },
  ],
  spikes: [
    { id: 'pit-spikes', x: 150, y: 375, w: 255, h: 25 },
    { id: 'pit-spikes-2', x: 495, y: 375, w: 45, h: 25 },
  ],
  brittleBridges: [
    { id: 'bridge-1', x: 150, y: 320, w: 255, h: 16, crumbleDelay: 0.3 },
  ],
  levers: [],
  gates: [],
  lasers: [
    {
      id: 'laser-1',
      x: 485,
      y: 110,
      height: 210,
      period: 8.0,
      fireDuration: 6.5,
      phaseOffset: 6.5,
    },
    {
      id: 'laser-2',
      x: 545,
      y: 110,
      height: 210,
      period: 8.0,
      fireDuration: 6.5,
      phaseOffset: 2.5,
    },
  ],
  tutorialSteps: [
    {
      id: 'tut-1',
      trigger: 'START',
      message: 'Move Echo right with A / D (or Arrow Keys) and cross the bridge.',
    },
    {
      id: 'tut-2',
      trigger: 'BRIDGE_CRUMBLED',
      message:
        'The bridge broke! Drag amber PAST.exe (-2.0s) over the RIGHT half of the bridge (keep the start in PRESENT).',
      highlightWindow: 'past',
    },
    {
      id: 'tut-3',
      trigger: 'PAST_OVER_PIT',
      message:
        'Step on the start of the bridge in PRESENT, then run or jump into PAST before the 0.3s crumble!',
      highlightWindow: 'past',
    },
    {
      id: 'tut-4',
      trigger: 'CROSSED_PIT',
      message:
        'These lasers run on an 8s cycle, 4s out of phase! Drag violet FUTURE.exe (+4.0s) over the right laser to sync them.',
      highlightWindow: 'future',
    },
    {
      id: 'tut-5',
      trigger: 'FUTURE_OVER_GATE',
      message:
        'Lasers synced! Watch the dashed warning — jump the gap as soon as both beams turn off!',
    },
    {
      id: 'tut-6',
      trigger: 'LEVEL_COMPLETE',
      message: 'LEVEL 01 SYNCED! Ready for Level 02 →',
    },
  ],
};
