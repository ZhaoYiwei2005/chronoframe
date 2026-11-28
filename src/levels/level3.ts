/**
 * [Person 3 — feat/levels]
 * Level 3: "Quantum Strike" — superposed missile/strike pairs collapse when
 * observed inside FUTURE (+2.5s), triggering a 4.0s recharge cooldown while
 * PRESENT keeps displaying both versions in blue so the player must remember.
 */

import { LevelConfig } from '../shared/types';

export const level3: LevelConfig = {
  id: 'level-3',
  name: 'LEVEL 03: QUANTUM STRIKE',
  worldOrigin: { x: 0, y: 0 },
  worldWidth: 720,
  worldHeight: 480,
  spawn: { x: 45, y: 280 },
  portal: { x: 658, y: 242, w: 36, h: 78 },
  windows: {
    present: { offsetSec: 0.0, width: 720, height: 480, enabled: true },
    past: { enabled: false },
    future: {
      offsetSec: 2.5,
      width: 260,
      height: 260,
      enabled: true,
      cooldownSec: 4.0,
      postObserveSec: 1.0,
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
      id: 'l3-tut-1',
      trigger: 'START',
      message:
        'Quantum missiles fire in pairs—unobserved, BOTH kill! Drag FUTURE (+2.5s) over Zone 1.',
      highlightWindow: 'future',
    },
    {
      id: 'l3-tut-2',
      trigger: 'FUTURE_OBSERVED_Z1',
      message:
        'Collapsed in FUTURE! Red = real missile, faded blue = harmless. Memorize which one!',
    },
    {
      id: 'l3-tut-3',
      trigger: 'FUTURE_COOLDOWN_Z1',
      message:
        'FUTURE recharging! In PRESENT both still look blue—cross Zone 1 from memory.',
    },
    {
      id: 'l3-tut-4',
      trigger: 'REACHED_MID_PAD',
      message:
        'Safe pad! Once FUTURE recharges, drag it over Zone 2 to collapse Spot A or Spot B.',
      highlightWindow: 'future',
    },
    {
      id: 'l3-tut-5',
      trigger: 'FUTURE_OBSERVED_Z2',
      message:
        'Spot collapsed! Wait out the strike in the harmless spot, then run into SYNC CORE!',
    },
    {
      id: 'l3-tut-6',
      trigger: 'LEVEL_COMPLETE',
      message: 'LEVEL 03 SYNCED! Quantum reality collapsed and cleared.',
    },
  ],
};
