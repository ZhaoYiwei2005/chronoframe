/**
 * [Person 1 — feat/sync]
 * Multi-window spawner (Launch All 3 Windows), popup-blocker detection,
 * and Chrome title-bar / viewport screen offset calculation.
 */

import type { TimelineMode } from '../shared/types';
import type { WindowBounds } from '../shared/protocol';
import { getSyncTimestamp } from './clock';

export interface LaunchResult {
  /** Modes opened or already known to be running. */
  opened: TimelineMode[];
  blocked: TimelineMode[];
}

export interface LaunchOptions {
  activeModes?: Iterable<TimelineMode>;
  forceReload?: boolean;
}

export interface ViewportCalibration {
  offsetX: number;
  offsetY: number;
}

let viewportCalibration: ViewportCalibration = { offsetX: 0, offsetY: 0 };

export function setViewportCalibration(calibration: ViewportCalibration): void {
  if (!Number.isFinite(calibration.offsetX) || !Number.isFinite(calibration.offsetY)) {
    throw new RangeError('Viewport calibration must contain finite offsets.');
  }
  viewportCalibration = { ...calibration };
}

export function getViewportCalibration(): ViewportCalibration {
  return { ...viewportCalibration };
}

const WINDOW_NAMES: Record<TimelineMode, string> = {
  present: 'chronoframe-present',
  past: 'chronoframe-past',
  future: 'chronoframe-future',
};
const WINDOW_SIZES: Record<TimelineMode, { width: number; height: number }> = {
  present: { width: 720, height: 480 },
  past: { width: 340, height: 340 },
  future: { width: 340, height: 380 },
};
const LAUNCH_ORDER: readonly TimelineMode[] = ['present', 'past', 'future'];
const windowRefs: Partial<Record<TimelineMode, Window>> = {};

export function buildWindowUrl(mode: TimelineMode, levelId?: string): string {
  const url = new URL(window.location.origin);
  url.pathname = window.location.pathname;
  url.searchParams.set('mode', mode);
  if (levelId !== undefined) url.searchParams.set('levelId', levelId);
  return url.href;
}

function computeWindowLayout(mode: TimelineMode) {
  const screen = window.screen as Screen & { availLeft?: number; availTop?: number };
  const leftEdge = screen.availLeft ?? 0;
  const topEdge = screen.availTop ?? 0;
  const availableWidth = Math.max(1, screen.availWidth);
  const availableHeight = Math.max(1, screen.availHeight);
  const width = Math.min(WINDOW_SIZES[mode].width, availableWidth);
  const height = Math.min(WINDOW_SIZES[mode].height, availableHeight);
  const presentWidth = Math.min(WINDOW_SIZES.present.width, availableWidth);
  const presentLeft = leftEdge + (availableWidth - presentWidth) / 2;
  const requestedLeft = mode === 'present' ? presentLeft
    : mode === 'past' ? presentLeft - width - 16
      : presentLeft + presentWidth + 16;
  const left = Math.round(Math.max(leftEdge, Math.min(requestedLeft, leftEdge + availableWidth - width)));
  const top = Math.round(topEdge + (availableHeight - height) / 2);
  return { width, height, left, top };
}

/** Call synchronously from a user click, including each individual retry. */
export function launchWindow(mode: TimelineMode, levelId?: string, options?: LaunchOptions): boolean {
  if (!options?.forceReload) {
    const existing = windowRefs[mode];
    if (existing && !existing.closed) {
      // A browser may decline focus; the existing game must still not be navigated.
      try { existing.focus(); } catch { /* Already open. */ }
      return true;
    }
    if (options?.activeModes && new Set(options.activeModes).has(mode)) return true;
  }

  const { width, height, left, top } = computeWindowLayout(mode);
  try {
    const opened = window.open(buildWindowUrl(mode, levelId), WINDOW_NAMES[mode],
      `popup=yes,width=${width},height=${height},left=${left},top=${top}`);
    if (!opened) return false;
    windowRefs[mode] = opened;
    return true;
  } catch {
    return false;
  }
}

export function launchAllWindows(levelId: string, options?: LaunchOptions): LaunchResult {
  // Materialize once: activeModes can be a single-use generator.
  const launchOptions = { ...options, activeModes: new Set(options?.activeModes) };
  const result: LaunchResult = { opened: [], blocked: [] };
  for (const mode of LAUNCH_ORDER) {
    const succeeded = launchWindow(mode, levelId, launchOptions);
    result[succeeded ? 'opened' : 'blocked'].push(mode);
  }
  return result;
}

/**
 * Pass focusedAt captured with getSyncTimestamp() on focus, retaining it between polls.
 */
export function getMyWindowBounds(mode: TimelineMode, focusedAt: number): WindowBounds {
  const widthDifference = window.outerWidth - window.innerWidth;
  const borderX = widthDifference >= 0 && widthDifference <= 32 ? widthDifference / 2 : 0;
  // Bottom-docked DevTools still affects this estimate; undock it or calibrate.
  const titleBarH = Math.max(0, window.outerHeight - window.innerHeight - borderX);
  return {
    mode,
    viewportX: window.screenX + borderX + viewportCalibration.offsetX,
    viewportY: window.screenY + titleBarH + viewportCalibration.offsetY,
    width: window.innerWidth,
    height: window.innerHeight,
    focusedAt,
    aliveAt: getSyncTimestamp(),
  };
}
