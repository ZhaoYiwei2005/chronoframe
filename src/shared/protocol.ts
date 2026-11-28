/**
 * LOCKED BROADCASTCHANNEL PROTOCOL [ALL]
 * Shared sync contract between LaunchHub, PAST.exe, PRESENT.exe, and FUTURE.exe.
 */

import { TimelineMode, WorldEvent } from './types';

export const CHANNEL_NAME = 'chronoframe-sync-v1';

export interface WindowBounds {
  mode: TimelineMode;
  viewportX: number; // screenX + left chrome border
  viewportY: number; // screenY + title bar height
  width: number;     // innerWidth
  height: number;    // innerHeight
  focusedAt: number; // getSyncTimestamp() on focus; shared-origin ms (highest = topmost)
  aliveAt: number;   // getSyncTimestamp() heartbeat; same shared-origin ms as focusedAt
}

export interface InputState {
  left: boolean;
  right: boolean;
  jump: boolean;
  restart: boolean;
}

export interface EchoState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  dead: boolean;
}

export interface FutureCooldownStatus {
  coolingDown: boolean;
  remainingSec: number;
  cooldownTotalSec: number;
  observedZoneId?: string;
}

export interface WorldSnapshot {
  levelId: string;
  worldTime: number;
  echo: EchoState;
  eventLog: WorldEvent[];
  activeTutorialId: string | null;
  levelCleared: boolean;
  worldAnchor: { x: number; y: number }; // Desktop origin of level (0,0)
  futureStatus?: FutureCooldownStatus;
}

export type SyncMessage =
  | { type: 'WINDOW_BOUNDS'; payload: WindowBounds }
  | { type: 'WINDOW_CLOSED'; mode: TimelineMode }
  | { type: 'INPUT_STATE'; source: TimelineMode; payload: InputState }
  | { type: 'WORLD_SNAPSHOT'; payload: WorldSnapshot }
  | { type: 'LOAD_LEVEL'; levelId: string }
  | { type: 'RESET_LEVEL' };
