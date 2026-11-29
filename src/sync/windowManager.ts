/**
 * [Person 1 — feat/sync]
 * Multi-window spawner (Launch All 3 Windows), popup-blocker detection,
 * and Chrome title-bar / viewport screen offset calculation.
 */

import { isWindowEnabled } from '../shared/types';
import type { TimelineMode } from '../shared/types';
import type { WindowBounds } from '../shared/protocol';
import { getLevelById } from '../levels';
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
const windowRefs = new WeakMap<Window, Partial<Record<TimelineMode, Window>>>();
const PENDING_LAUNCH = '__chronoframePendingLaunch';
type LaunchWindow = Window & { [PENDING_LAUNCH]?: boolean };

function focusWindow(target: Window): void {
  try { target.focus(); } catch { /* Focus may be denied without making the window unavailable. */ }
}

function getLaunchLevel(levelId?: string) {
  if (!levelId) return undefined;
  const level = getLevelById(levelId);
  // Synthetic consumers such as the sync harness do not inherit a fallback level's restrictions.
  return level.id === levelId ? level : undefined;
}

export function buildWindowUrl(mode: TimelineMode, levelId?: string): string {
  const url = new URL(window.location.origin);
  url.pathname = window.location.pathname;
  url.searchParams.set('mode', mode);
  if (levelId) url.searchParams.set('levelId', levelId);
  return url.href;
}

function getWindowSize(mode: TimelineMode, levelId?: string): { width: number; height: number } {
  const fallback = WINDOW_SIZES[mode];
  const level = getLaunchLevel(levelId);
  return {
    width: level?.windows?.[mode]?.width ?? fallback.width,
    height: level?.windows?.[mode]?.height ?? fallback.height,
  };
}

export function resizeWindowToLevel(mode: TimelineMode, levelId: string): void {
  if (typeof window === 'undefined') return;
  const target = getWindowSize(mode, levelId);
  if (Math.abs(window.innerWidth - target.width) <= 4 && Math.abs(window.innerHeight - target.height) <= 4) {
    return;
  }
  const chromeW = Math.max(0, Math.min(48, window.outerWidth - window.innerWidth));
  const chromeH = Math.max(0, Math.min(160, window.outerHeight - window.innerHeight));
  try {
    window.resizeTo(target.width + chromeW, target.height + chromeH);
  } catch {
    /* Non-popup tabs or restricted environments may ignore resizeTo. */
  }
}

function computeWindowLayout(mode: TimelineMode, levelId?: string) {
  const screen = window.screen as Screen & { availLeft?: number; availTop?: number };
  const leftEdge = screen.availLeft ?? 0;
  const topEdge = screen.availTop ?? 0;
  const availableWidth = Math.max(1, screen.availWidth);
  const availableHeight = Math.max(1, screen.availHeight);
  const targetSize = getWindowSize(mode, levelId);
  const presentTarget = getWindowSize('present', levelId);
  const width = Math.min(targetSize.width, availableWidth);
  const height = Math.min(targetSize.height, availableHeight);
  const presentWidth = Math.min(presentTarget.width, availableWidth);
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
  // Disabled modes cannot be opened, focused, or force-reloaded for this level.
  if (!isWindowEnabled(getLaunchLevel(levelId), mode)) return false;
  let localRefs = windowRefs.get(window);
  if (!localRefs) { localRefs = {}; windowRefs.set(window, localRefs); }
  if (!options?.forceReload) {
    const existing = localRefs[mode];
    if (existing && !existing.closed) {
      focusWindow(existing);
      return true;
    }
    // A directly observed closure takes precedence over a delayed heartbeat registry.
    if (!existing && options?.activeModes && new Set(options.activeModes).has(mode)) return true;
  }

  const { width, height, left, top } = computeWindowLayout(mode, levelId);
  try {
    // An empty URL reacquires an existing named window without navigating it.
    const opened = window.open('', WINDOW_NAMES[mode],
      `popup=yes,width=${width},height=${height},left=${left},top=${top}`) as LaunchWindow | null;
    if (!opened) return false;
    let initialize = false;
    try {
      initialize = opened.location.href === 'about:blank' && !opened[PENDING_LAUNCH];
    } catch { /* An unreadable existing window must not be overwritten by ordinary recovery. */ }
    if (options?.forceReload || initialize) {
      // This lives on the target, so another launcher cannot replace a pending initial load.
      try { opened[PENDING_LAUNCH] = true; } catch { /* Explicit reload may target another origin. */ }
      try { opened.location.replace(buildWindowUrl(mode, levelId)); }
      catch (error) {
        try { delete opened[PENDING_LAUNCH]; } catch { /* Cross-origin targets may reject access. */ }
        throw error;
      }
    } else { focusWindow(opened); }
    localRefs[mode] = opened;
    return true;
  } catch {
    return false;
  }
}

export function launchAllWindows(levelId: string, options?: LaunchOptions): LaunchResult {
  // Materialize once: activeModes can be a single-use generator.
  const launchOptions = { ...options, activeModes: new Set(options?.activeModes) };
  const level = getLaunchLevel(levelId);
  const result: LaunchResult = { opened: [], blocked: [] };
  for (const mode of LAUNCH_ORDER) {
    if (level && !isWindowEnabled(level, mode)) continue;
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
