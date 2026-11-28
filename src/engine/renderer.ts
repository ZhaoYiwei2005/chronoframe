/**
 * [Person 2 — feat/engine]
 * 60 FPS HTML5 Canvas renderer for PAST (-2.0s), PRESENT (0.0s), and FUTURE (+2.0s).
 */

import { LevelConfig, TimelineMode } from '../shared/types';
import { WindowBounds, WorldSnapshot } from '../shared/protocol';

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  mode: TimelineMode,
  _level: LevelConfig,
  _snapshot: WorldSnapshot,
  _myBounds: WindowBounds
): void {
  // TODO [P2]: Translate by desktop anchor, render cyber grid, evaluated entities, Echo, and timers.
  ctx.fillStyle = mode === 'past' ? '#1a140a' : mode === 'future' ? '#140c20' : '#0d131c';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}
