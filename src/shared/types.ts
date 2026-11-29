/**
 * LOCKED SHARED CONTRACT [ALL]
 * Agree as a team before modifying these types.
 */

export type TimelineMode = 'past' | 'present' | 'future';

export const TIMELINE_OFFSET_SEC: Record<TimelineMode, number> = {
  past: -2.0,
  present: 0.0,
  future: 4.0,
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type WorldEvent =
  | {
      type: 'BRIDGE_TOUCHED' | 'LEVER_PULLED';
      entityId: string;
      at: number; // World clock timestamp (seconds) when triggered in PRESENT
    }
  | {
      /**
       * Level 5 mechanisms (all stamped with the PRESENT world clock):
       * SWITCH_HIT (jump/floor switch), BOX_PICKED / BOX_DROPPED / BOX_RELEASED (balloon box),
       * PLATE_LATCHED (a latching plate was first pressed, seen through whichever window covers it),
       * CHECKPOINT_REACHED.
       */
      type:
        | 'SWITCH_HIT'
        | 'BOX_PICKED'
        | 'BOX_DROPPED'
        | 'BOX_RELEASED'
        | 'PLATE_LATCHED'
        | 'CHECKPOINT_REACHED';
      entityId: string;
      at: number;
    }
  | {
      type: 'PAIR_OBSERVED';
      entityId: string;
      cycleIndex: number;
      outcome: 'a' | 'b';
      at: number; // World clock timestamp (seconds) when FUTURE observed the pair
    };

export type TutorialTrigger =
  | 'START'
  | 'BRIDGE_CRUMBLED'
  | 'PAST_OVER_PIT'
  | 'PAST_OVER_DOCK'
  | 'BOARDING_PAUSE'
  | 'ON_MOVING_PLATFORM'
  | 'FUTURE_OVER_LASERS'
  | 'LOCKED_OUTSIDE'
  | 'ROUND_1_SAFE'
  | 'FINAL_ROUND_OPEN'
  | 'FUTURE_OBSERVED_Z1'
  | 'REACHED_MID_PAD'
  | 'FUTURE_OBSERVED_Z2'
  | 'CROSSED_PIT'
  | 'LEVER_PULLED'
  | 'FUTURE_OVER_GATE'
  | 'LADDER_APPEARED'
  | 'CHECKPOINT_REACHED'
  | 'BOX_PICKED'
  | 'BOX_ON_PLATE'
  | 'BOX_RELEASED'
  | 'PLATE_LATCHED'
  | 'PORTAL_OPENED'
  | 'LEVEL_COMPLETE';

export interface TutorialStep {
  id: string;
  trigger: TutorialTrigger;
  message: string;
  highlightWindow?: TimelineMode;
}

export interface TimelineWindowConfig {
  offsetSec?: number;
  width?: number;
  height?: number;
  /** False if this window is offline for the level (e.g. PAST in Level 3). Defaults to true. */
  enabled?: boolean;
  /**
   * Cursed lens (pink): Echo dies the moment any part of them is inside this window's
   * area. The window can still be used to look ahead, but not to play inside.
   */
  cursed?: boolean;
}

export interface LaserSequenceConfig {
  id: string;
  x: number;
  y: number;
  height: number;
  slotWidth: number;
  slotCount: number;
  initialLockSec: number;
  moveSec: number;
  holdSec: number;
  rounds: number;
  /** Length of round 1's move phase (Echo entering the bank); defaults to moveSec. */
  firstMoveSec?: number;
  /** Start only when this plate latches (PLATE_LATCHED); every bay stays on until then. */
  startOnPlate?: string;
  /** Switch id whose SWITCH_HIT turns every bay off for good. */
  offOnSwitch?: string;
  /** Colour tag shared with the switch that turns this bank off. */
  color?: string;
}

export interface MovingPlatformConfig {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
  h: number;
  /** Oscillation period in seconds when mode is 'loop' (default). */
  period?: number;
  /** 'loop' (smooth back-and-forth) or 'oneway' (departs at departAt and stays at x2,y2). */
  mode?: 'loop' | 'oneway';
  /** World/local timeline timestamp (seconds) when a 'oneway' platform leaves (x1,y1). */
  departAt?: number;
  /** Travel speed in px/s for 'oneway' platforms (falls back to period if omitted). */
  speed?: number;
  /** Pause the world clock until Echo boards this platform in the specified timeline. */
  waitForBoardingIn?: TimelineMode;
  /** World time at which boarding pauses the clock; defaults to zero. */
  pauseForBoardingAtSec?: number;
  /** Continuous supported time required before departure, measured in physics seconds. */
  boardingDelaySec?: number;
  /** 'oneway' only: stay docked until this switch is hit, then depart (replaces departAt). */
  startOnSwitch?: string;
  /** 'oneway' only: when this switch is hit, travel back to (x1, y1). */
  returnOnSwitch?: string;
  /** Speed (px/s) for the return trip; defaults to speed. */
  returnSpeed?: number;
}

/** Jump switch (Echo's head hits it from below) or floor switch (Echo touches it). Fires SWITCH_HIT once. */
export interface SwitchConfig extends Rect {
  id: string;
  kind: 'jump' | 'floor';
  color?: string;
}

/** Climb by holding Up/W (or Space) while touching it; step sideways to let go. */
export interface LadderConfig extends Rect {
  id: string;
  /** Only exists after this switch is hit... */
  appearOnSwitch?: string;
  /** ...and crumbles this many seconds later. Time-locked: windows don't change it. */
  lifetimeSec?: number;
  color?: string;
}

/** Pressed only by the balloon box (Echo has no copy in PAST/FUTURE; objects do). */
export interface PressurePlateConfig extends Rect {
  id: string;
  /** Which box state presses it: sitting on it ('onPlate') or floated up against it ('docked'). */
  pressedWhenBox: 'onPlate' | 'docked';
  /** Records PLATE_LATCHED the first time it is pressed (seen through the covering window). */
  latch?: boolean;
  color?: string;
}

/** Floor hatch over a ladder hole: solid when closed. */
export interface HatchConfig extends Rect {
  id: string;
  /** Open while this plate is pressed, read in whichever window covers the plate. */
  openWhilePlate?: string;
  /** Open until this switch is hit, then shut for good. Time-locked. */
  closeOnSwitch?: string;
  color?: string;
}

/** Vertical laser that switches off for good once a plate latches. */
export interface PlateLaserConfig {
  id: string;
  x: number;
  y: number;
  height: number;
  offOnPlate: string;
  color?: string;
}

/** Carryable balloon box: pick up / drop with the interact key (E or F). */
export interface BalloonBoxConfig {
  id: string;
  /** Pedestal position (top-left of the box). */
  x: number;
  y: number;
  size: number;
  /** The only plate it can be dropped on. */
  dropPlateId: string;
  /** Rise speed (px/s) once Echo lets go of it on the plate. */
  riseSpeed: number;
  /** Box top y when it has floated up against the ceiling. */
  dockY: number;
}

export interface CheckpointConfig extends Rect {
  id: string;
  spawn: { x: number; y: number };
  /** Event entity ids that survive a respawn here (everything else resets). */
  keepEntityIds: string[];
}

export interface QuantumZoneConfig {
  id: string;
  kind: 'skimmer' | 'strike';
  x: number;
  y: number;
  w: number;
  h: number;
  period: number;
  firstAt: number;
  /** Skimmer fields */
  launchX?: number;
  endX?: number;
  speed?: number;
  missileWidth?: number;
  missileHeight?: number;
  lowY?: number;
  highY?: number;
  /** Strike fields */
  spotA?: { x: number; w: number };
  spotB?: { x: number; w: number };
  dropDuration?: number;
  blastDuration?: number;
  topY?: number;
  floorY?: number;
}

export interface LevelConfig {
  id: string;
  name: string;
  worldOrigin: { x: number; y: number };
  worldWidth: number;
  worldHeight: number;
  spawn: { x: number; y: number };
  portal: Rect;
  /** Optional global countdown (seconds from spawn/respawn) after which SYNC CORE vanishes. */
  portalExpireSec?: number;
  windows?: Partial<Record<TimelineMode, TimelineWindowConfig>>;
  platforms: Array<Rect & { id: string }>;
  spikes: Array<Rect & { id: string }>;
  brittleBridges: Array<Rect & { id: string; crumbleDelay: number }>;
  levers: Array<{ id: string; x: number; y: number; targetGateId: string }>;
  gates: Array<Rect & { id: string; chargeDuration: number; stayOpenDuration?: number }>;
  lasers: Array<{
    id: string;
    x: number;
    y: number;
    height: number;
    period: number;
    fireDuration: number;
    phaseOffset: number;
  }>;
  movingPlatforms?: MovingPlatformConfig[];
  laserSequences?: LaserSequenceConfig[];
  quantumZones?: QuantumZoneConfig[];
  switches?: SwitchConfig[];
  ladders?: LadderConfig[];
  pressurePlates?: PressurePlateConfig[];
  hatches?: HatchConfig[];
  plateLasers?: PlateLaserConfig[];
  balloonBox?: BalloonBoxConfig;
  checkpoint?: CheckpointConfig;
  /** SYNC CORE stays shut until this switch is hit (time-locked). */
  portalOpenOnSwitch?: string;
  tutorialSteps?: TutorialStep[];
}

export function getTimelineOffset(
  level: Pick<LevelConfig, 'windows'> | null | undefined,
  mode: TimelineMode
): number {
  return level?.windows?.[mode]?.offsetSec ?? TIMELINE_OFFSET_SEC[mode];
}

export function isWindowEnabled(
  level: Pick<LevelConfig, 'windows'> | null | undefined,
  mode: TimelineMode
): boolean {
  return level?.windows?.[mode]?.enabled !== false;
}

export function isWindowCursed(
  level: Pick<LevelConfig, 'windows'> | null | undefined,
  mode: TimelineMode
): boolean {
  return isWindowEnabled(level, mode) && level?.windows?.[mode]?.cursed === true;
}
