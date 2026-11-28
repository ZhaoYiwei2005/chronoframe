/**
 * [Person 3 — feat/levels]
 * Level 1: "Broken Bridge" + 6 interactive tutorial triggers.
 */

import { LevelConfig } from '../shared/types';

export const level1: LevelConfig = {
  id: 'level-1',
  name: 'LEVEL 01: BROKEN BRIDGE',
  worldOrigin: { x: 0, y: 0 },
  worldWidth: 720,
  worldHeight: 480,
  spawn: { x: 70, y: 280 },
  portal: { x: 645, y: 242, w: 36, h: 78 },
  platforms: [
    { id: 'left-ledge', x: 0, y: 320, w: 190, h: 160 },
    { id: 'right-ledge', x: 390, y: 320, w: 330, h: 160 },
  ],
  spikes: [{ id: 'pit-spikes', x: 190, y: 375, w: 200, h: 25 }],
  brittleBridges: [
    { id: 'bridge-1', x: 190, y: 320, w: 200, h: 16, crumbleDelay: 0.35 },
  ],
  levers: [{ id: 'lever-1', x: 445, y: 312, targetGateId: 'gate-1' }],
  gates: [{ id: 'gate-1', x: 550, y: 225, w: 22, h: 95, chargeDuration: 2.0 }],
  lasers: [
    {
      id: 'laser-1',
      x: 505,
      y: 110,
      height: 210,
      period: 4.5,
      fireDuration: 0.7,
      phaseOffset: 1.5,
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
      message: 'The bridge broke! Drag the amber PAST.exe (-2.0s) window over the spike pit.',
      highlightWindow: 'past',
    },
    {
      id: 'tut-3',
      trigger: 'PAST_OVER_PIT',
      message: 'Sprint across now! The crumble catches up to the Past in 2.0 seconds!',
      highlightWindow: 'past',
    },
    {
      id: 'tut-4',
      trigger: 'CROSSED_PIT',
      message: 'Great! Walk onto the red lever to charge the locked gate (takes 2.0s).',
    },
    {
      id: 'tut-5',
      trigger: 'LEVER_PULLED',
      message:
        "Don't wait! Drag violet FUTURE.exe (+2.0s) over the gate — it's already open there! Watch the dashed laser warning.",
      highlightWindow: 'future',
    },
    {
      id: 'tut-5b',
      trigger: 'FUTURE_OVER_GATE',
      message:
        'The gate is open in the FUTURE (+2.0s)! Run through it now, and wait out the laser if the dashed warning appears.',
      highlightWindow: 'future',
    },
    {
      id: 'tut-6',
      trigger: 'LEVEL_COMPLETE',
      message: 'LEVEL 01 SYNCED! Ready for Level 02 →',
    },
  ],
};
