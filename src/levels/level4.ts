/**
 * [Person 3 — feat/levels]
 * Level 4: "Quantum Strike" — superposed missile/strike pairs collapse when
 * observed inside the narrow 160x260 FUTURE (+2.5s) spyglass while PRESENT
 * keeps displaying both versions in blue so the player must read ahead and remember.
 * FUTURE is a pink "cursed" lens: Echo dies on entering it, so the level can't be played
 * inside FUTURE (which would otherwise let you see the collapsed missiles while dodging).
 */

import { LevelConfig } from '../shared/types';

export const level4: LevelConfig = {
  id: 'level-4',
  name: 'LEVEL 04: QUANTUM STRIKE',
  worldOrigin: { x: 0, y: 0 },
  worldWidth: 720,
  worldHeight: 480,
  spawn: { x: 45, y: 280 },
  portal: { x: 658, y: 242, w: 36, h: 78 },
  windows: {
    present: { offsetSec: 0.0, width: 720, height: 480, enabled: true },
    past: { offsetSec: -2.0, width: 340, height: 340, enabled: true },
    future: {
      offsetSec: 2.5,
      width: 160,
      height: 260,
      enabled: true,
      // Pink cursed lens: look ahead with it, but Echo dies if any part of them is inside it.
      cursed: true,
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
  quantumZones: [
    {
      id: 'z1',
      kind: 'skimmer',
      x: 115,
      y: 220,
      w: 260,
      h: 100,
      period: 2.6,
      firstAt: 0.6,
      launchX: 365,
      endX: 105,
      speed: 280,
      missileWidth: 26,
      missileHeight: 12,
      lowY: 302,
      highY: 244,
    },
    {
      id: 'z2',
      kind: 'strike',
      x: 465,
      y: 140,
      w: 160,
      h: 180,
      period: 2.7,
      firstAt: 1.2,
      dropDuration: 0.25,
      blastDuration: 1.5,
      topY: 140,
      floorY: 320,
      spotA: { x: 465, w: 80 },
      spotB: { x: 545, w: 80 },
    },
  ],
  tutorialSteps: [
    {
      id: 'l4-tut-1',
      trigger: 'START',
      message:
        'Quantum missiles fire in pairs—unobserved, BOTH kill! Drag the pink FUTURE (+2.5s) over Zone 1. It is CURSED: never let Echo inside it.',
      highlightWindow: 'future',
    },
    {
      id: 'l4-tut-2',
      trigger: 'FUTURE_OBSERVED_Z1',
      message:
        'Collapsed in FUTURE! Red = real missile, faded blue = harmless. Move FUTURE out of the way, then cross Zone 1 when it arrives!',
    },
    {
      id: 'l4-tut-3',
      trigger: 'REACHED_MID_PAD',
      message:
        'Safe pad! Drag FUTURE over Zone 2 to collapse Spot A or Spot B before stepping in.',
      highlightWindow: 'future',
    },
    {
      id: 'l4-tut-4',
      trigger: 'FUTURE_OBSERVED_Z2',
      message:
        'Spot collapsed! Wait out the strike in the harmless spot, then sprint to SYNC CORE!',
    },
    {
      id: 'l4-tut-5',
      trigger: 'LEVEL_COMPLETE',
      message: 'LEVEL 04 SYNCED! Quantum reality collapsed and cleared.',
    },
  ],
};
