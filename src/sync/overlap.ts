/**
 * [Person 1 — feat/sync]
 * 2D window overlap box calculation and Z-order timeline resolver.
 */

import { Rect, TimelineMode } from '../shared/types';
import { WindowBounds } from '../shared/protocol';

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

export function resolveTimelineAt(
  desktopX: number,
  desktopY: number,
  windows: Partial<Record<TimelineMode, WindowBounds>>
): TimelineMode {
  // TODO [P1]: Return topmost window (highest focusedAt) covering (desktopX, desktopY).
  void desktopX;
  void desktopY;
  void windows;
  return 'present';
}
