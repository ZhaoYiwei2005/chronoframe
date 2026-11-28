/**
 * LOCKED SHARED CONTRACT [ALL]
 * Agree as a team before modifying these types.
 */

export type TimelineMode = 'past' | 'present' | 'future';

export const TIMELINE_OFFSET_SEC: Record<TimelineMode, number> = {
  past: -2.0,
  present: 0.0,
  future: 2.0,
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WorldEvent {
  type: 'BRIDGE_TOUCHED' | 'LEVER_PULLED';
  entityId: string;
  at: number; // World clock timestamp (seconds) when triggered in PRESENT
}

export type TutorialTrigger =
  | 'START'
  | 'BRIDGE_CRUMBLED'
  | 'PAST_OVER_PIT'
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

export interface LevelConfig {
  id: string;
  name: string;
  worldOrigin: { x: number; y: number };
  worldWidth: number;
  worldHeight: number;
  spawn: { x: number; y: number };
  portal: Rect;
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
    futureOnly?: boolean;
  }>;
  movingPlatforms?: Array<{
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    w: number;
    h: number;
    period: number;
  }>;
  tutorialSteps?: TutorialStep[];
}
