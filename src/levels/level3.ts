/**
 * [Person 3 — feat/levels]
 * Level 3: "Five Beams" — 5 vertical laser bays lock on at start with a
 * countdown, drop together for 2.5s so Echo can reposition, then fire 4 of 5
 * slots (repeating 3 times across the front 4 slots, then opening Exit Slot 5).
 * Drag FUTURE (+3.5s) over the array to preview which slot stays safe next!
 */

import { LevelConfig } from '../shared/types';

export const level3: LevelConfig = {
  id: 'level-3',
  name: 'LEVEL 03: FIVE BEAMS',
  worldOrigin: { x: 0, y: 0 },
  worldWidth: 720,
  worldHeight: 480,
  spawn: { x: 75, y: 280 },
  portal: { x: 645, y: 242, w: 36, h: 78 },
  windows: {
    present: { offsetSec: 0.0, width: 720, height: 480, enabled: true },
    past: { offsetSec: -2.0, width: 340, height: 340, enabled: true },
    future: {
      offsetSec: 4.0,
      width: 360,
      height: 340,
      enabled: true,
    },
  },
  platforms: [
    { id: 'floor', x: 0, y: 320, w: 720, h: 160 },
  ],
  spikes: [],
  brittleBridges: [],
  levers: [],
  gates: [],
  lasers: [],
  laserSequences: [
    {
      id: 'ls-1',
      x: 130,
      y: 90,
      height: 230,
      slotWidth: 80,
      slotCount: 5,
      initialLockSec: 3.0,
      moveSec: 3.5,
      holdSec: 3.0,
      rounds: 4,
    },
  ],
  tutorialSteps: [
    {
      id: 'l3-tut-1',
      trigger: 'START',
      message:
        'All 5 lasers lock first! Drag FUTURE (+4.0s) over the beams to preview Round 1.',
      highlightWindow: 'future',
    },
    {
      id: 'l3-tut-2',
      trigger: 'FUTURE_OVER_LASERS',
      message:
        'Enter inside! When Round 1 drops, run past Laser 1 into the green middle slot (2–4).',
      highlightWindow: 'future',
    },
    {
      id: 'l3-tut-lockout',
      trigger: 'LOCKED_OUTSIDE',
      message: 'Laser 1 locked behind! Press R to restart and enter during Round 1.',
    },
    {
      id: 'l3-tut-3',
      trigger: 'ROUND_1_SAFE',
      message:
        'Locked inside bays 2–4! Watch FUTURE to jump to the next safe middle slot.',
      highlightWindow: 'future',
    },
    {
      id: 'l3-tut-4',
      trigger: 'FINAL_ROUND_OPEN',
      message: 'FINAL ROUND! Exit Slot 5 opens—sprint through to SYNC CORE!',
    },
    {
      id: 'l3-tut-5',
      trigger: 'LEVEL_COMPLETE',
      message: 'LEVEL 03 SYNCED! All 4 laser rounds predicted and cleared.',
    },
  ],
};
