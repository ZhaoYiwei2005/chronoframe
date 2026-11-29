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
