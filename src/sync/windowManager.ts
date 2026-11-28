/**
 * [Person 1 — feat/sync]
 * Multi-window spawner (Launch All 3 Windows), popup-blocker detection,
 * and Chrome title-bar / viewport screen offset calculation.
 */

import { TimelineMode } from '../shared/types';
import { WindowBounds } from '../shared/protocol';
import { getSyncTimestamp } from './clock';

export interface LaunchResult {
  opened: TimelineMode[];
  blocked: TimelineMode[];
}

export function launchAllWindows(_levelId: string): LaunchResult {
  // TODO [P1]: Spawn PRESENT, PAST, and FUTURE popup windows at initial screen coords.
  return { opened: [], blocked: [] };
}

/**
 * Pass focusedAt captured with getSyncTimestamp() on focus, retaining it between polls.
 */
export function getMyWindowBounds(mode: TimelineMode, focusedAt: number): WindowBounds {
  const borderX = Math.max(0, (window.outerWidth - window.innerWidth) / 2);
  const titleBarH = Math.max(0, window.outerHeight - window.innerHeight - borderX);
  return {
    mode,
    viewportX: window.screenX + borderX,
    viewportY: window.screenY + titleBarH,
    width: window.innerWidth,
    height: window.innerHeight,
    focusedAt,
    aliveAt: getSyncTimestamp(),
  };
}
