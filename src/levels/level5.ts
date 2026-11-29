/**
 * [Person 3 — feat/levels]
 * Level 5: "Balloon Lift" — three-floor finale from the team sketch (docs/levels/level5.md).
 * Floor 1: switch B starts platform A and a 5s ladder; hop onto A's FUTURE copy to make it.
 * Floor 2: hold the balloon box on plate D for 10s, then PAST (-10s) keeps gate F open for 10s.
 * Floor 3: FUTURE (+2s) sees the box reach plate E early (laser I off for good, lasers H start),
 * then previews the safe bay. Switch 9 opens the portal and sends A back; PAST keeps a copy of A
 * at the far side for the final jump.
 */

import { LevelConfig } from '../shared/types';

const ORANGE = '#ea580c'; // switch B -> ladder 5 (and starts A)
const GREEN = '#16a34a'; // plate D -> gate F
const BLUE = '#2563eb'; // plate E -> laser I
const GOLD = '#ca8a04'; // switch 9 -> portal 12, lasers H, gate C, A back

export const level5: LevelConfig = {
  id: 'level-5',
  name: 'LEVEL 05: BALLOON LIFT',
  worldOrigin: { x: 0, y: 0 },
  worldWidth: 720,
  worldHeight: 700,
  spawn: { x: 40, y: 570 },
  portal: { x: 640, y: 532, w: 36, h: 78 },
  portalOpenOnSwitch: 'sw-9',
  windows: {
    present: { offsetSec: 0.0, width: 720, height: 700, enabled: true },
    past: { offsetSec: -10.0, width: 200, height: 150, enabled: true },
    future: { offsetSec: 2.0, width: 240, height: 140, enabled: true },
  },
  platforms: [
    // Floor 1 (y 610): ledge 11, right block (ladder 5 + portal 12)
    { id: 'f1-ledge', x: 0, y: 610, w: 150, h: 90 },
    { id: 'f1-right', x: 470, y: 610, w: 250, h: 90 },
    // Floor 2 (y 400): drop gap at 40-100, hole C at 470-510
    { id: 'f2-stub', x: 0, y: 400, w: 40, h: 18 },
    { id: 'f2-main', x: 100, y: 400, w: 370, h: 18 },
    { id: 'f2-right', x: 510, y: 400, w: 210, h: 18 },
    // Floor 3 (y 190): hole F at 150-190
    { id: 'f3-left', x: 0, y: 190, w: 150, h: 18 },
    { id: 'f3-main', x: 190, y: 190, w: 530, h: 18 },
  ],
  spikes: [
    { id: 'pit', x: 150, y: 680, w: 320, h: 20 },
    { id: 'reset-f3', x: 20, y: 172, w: 110, h: 18 },
    // Left of plate D: jump over it on the way to the ladder; touch it to reset to SAVE
    { id: 'reset-f2', x: 226, y: 382, w: 24, h: 18 },
  ],
  brittleBridges: [],
  levers: [],
  gates: [],
  lasers: [],
  movingPlatforms: [
    {
      id: 'ride-a',
      x1: 155,
      y1: 610,
      x2: 310,
      y2: 610,
      w: 100,
      h: 12,
      mode: 'oneway',
      speed: 32,
      startOnSwitch: 'sw-b',
      returnOnSwitch: 'sw-9',
      returnSpeed: 80,
    },
  ],
  switches: [
    { id: 'sw-b', kind: 'jump', x: 210, y: 520, w: 30, h: 10, color: ORANGE },
    { id: 'sw-9', kind: 'floor', x: 405, y: 186, w: 20, h: 4, color: GOLD },
  ],
  ladders: [
    { id: 'ladder-5', x: 478, y: 400, w: 24, h: 210, appearOnSwitch: 'sw-b', lifetimeSec: 5, color: ORANGE },
    { id: 'ladder-f', x: 158, y: 190, w: 24, h: 210 },
  ],
  pressurePlates: [
    { id: 'plate-d', x: 300, y: 396, w: 40, h: 4, pressedWhenBox: 'onPlate', color: GREEN },
    { id: 'plate-e', x: 300, y: 208, w: 40, h: 4, pressedWhenBox: 'docked', latch: true, color: BLUE },
  ],
  hatches: [
    { id: 'hatch-f', x: 150, y: 190, w: 40, h: 18, openWhilePlate: 'plate-d', color: GREEN },
    { id: 'hatch-c', x: 470, y: 400, w: 40, h: 18, closeOnSwitch: 'sw-9', color: GOLD },
  ],
  plateLasers: [{ id: 'laser-i', x: 210, y: 0, height: 190, offOnPlate: 'plate-e', color: BLUE }],
  laserSequences: [
    {
      id: 'lasers-h',
      x: 240,
      y: 36,
      height: 154,
      slotWidth: 40,
      slotCount: 5,
      initialLockSec: 0,
      firstMoveSec: 2.0,
      moveSec: 1.0,
      holdSec: 0.6,
      rounds: 3,
      startOnPlate: 'plate-e',
      offOnSwitch: 'sw-9',
      color: GOLD,
    },
  ],
  balloonBox: { id: 'box', x: 396, y: 376, size: 24, dropPlateId: 'plate-d', riseSpeed: 28.5, dockY: 262 },
  // SAVE only activates when Echo touches the flag (right of hole C); respawn at the flag
  checkpoint: {
    id: 'save',
    x: 536,
    y: 360,
    w: 26,
    h: 40,
    spawn: { x: 540, y: 360 },
    keepEntityIds: ['sw-b', 'save'],
  },
  tutorialSteps: [
    {
      id: 'l5-tut-1',
      trigger: 'START',
      message:
        'Drag FUTURE (+2s) over the pit. Jump onto platform A, then jump up into the orange switch B.',
      highlightWindow: 'future',
    },
    {
      id: 'l5-tut-2',
      trigger: 'LADDER_APPEARED',
      message:
        "A is slow and ladder 5 crumbles in 5s! Step onto A's FUTURE copy (2s ahead), hold Up to climb, then touch the SAVE flag.",
      highlightWindow: 'future',
    },
    {
      id: 'l5-tut-3',
      trigger: 'CHECKPOINT_REACHED',
      message: 'SAVE reached (any spikes bring you back here). Jump back over the hole and press E to pick up the balloon box.',
    },
    {
      id: 'l5-tut-4',
      trigger: 'BOX_PICKED',
      message: 'Carry it to the green plate D and press E to drop it. While the box sits on D, gate F is open.',
    },
    {
      id: 'l5-tut-5',
      trigger: 'BOX_ON_PLATE',
      message:
        'Stand on the box for 10s. Then drag PAST (-10s) over D (not E) and FUTURE over plate E, and step off.',
      highlightWindow: 'past',
    },
    {
      id: 'l5-tut-6',
      trigger: 'BOX_RELEASED',
      message: 'PAST still shows the box on D: gate F stays open for 10s. Climb through F! FUTURE sees it hit E early.',
      highlightWindow: 'past',
    },
    {
      id: 'l5-tut-7',
      trigger: 'PLATE_LATCHED',
      message: 'Laser I is off and lasers H started! Lift FUTURE above Echo to see the next safe bay. Switch 9 is in the last bay.',
      highlightWindow: 'future',
    },
    {
      id: 'l5-tut-8',
      trigger: 'PORTAL_OPENED',
      message:
        "Back down through F before PAST's 10s run out, drop to the bottom left, then PAST over A's old spot: jump A, A, portal!",
      highlightWindow: 'past',
    },
    {
      id: 'l5-tut-9',
      trigger: 'LEVEL_COMPLETE',
      message: 'LEVEL 05 SYNCED! Every window, all at once.',
    },
  ],
};
