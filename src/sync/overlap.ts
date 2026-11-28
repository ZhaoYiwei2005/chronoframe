/**
 * [Person 1 — feat/sync]
 * 2D window overlap box calculation and Z-order timeline resolver.
 */

import type { Rect, TimelineMode } from '../shared/types';
import type { WindowBounds } from '../shared/protocol';

export function getOverlapRect(a: WindowBounds, b: WindowBounds): Rect | null {
  const left = Math.max(a.viewportX, b.viewportX);
  const top = Math.max(a.viewportY, b.viewportY);
  const right = Math.min(a.viewportX + a.width, b.viewportX + b.width);
  const bottom = Math.min(a.viewportY + a.height, b.viewportY + b.height);
  if (left < right && top < bottom) {
    return { x: left, y: top, w: right - left, h: bottom - top };
  }
  return null;
}

export function isPointInWindow(x: number, y: number, bounds: WindowBounds): boolean {
  return x >= bounds.viewportX && x < bounds.viewportX + bounds.width
    && y >= bounds.viewportY && y < bounds.viewportY + bounds.height;
}

export function resolveTimelineAt(
  desktopX: number,
  desktopY: number,
  windows: Partial<Record<TimelineMode, WindowBounds>>
): TimelineMode {
  let owner: TimelineMode = 'present';
  let newestFocus = -Infinity;
  // Test higher-priority ties first, replacing only for a strictly newer focus.
  for (const mode of ['future', 'past', 'present'] as const) {
    const bounds = windows[mode];
    if (bounds && isPointInWindow(desktopX, desktopY, bounds) && bounds.focusedAt > newestFocus) {
      newestFocus = bounds.focusedAt;
      owner = mode;
    }
  }
  return owner;
}
