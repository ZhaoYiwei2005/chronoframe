import type { TimelineMode } from '../shared/types';
import type { InputState, WindowBounds } from '../shared/protocol';

/** Detached diagnostic snapshot; reading it never consumes physics input edges. */
export interface SyncDebugState {
  mode: TimelineMode;
  myBounds: WindowBounds;
  windows: Partial<Record<TimelineMode, WindowBounds>>;
  missingModes: TimelineMode[];
  input: InputState;
  lastSnapshotAt: number | null;
}

/** Plain text for a development overlay, console, or accessible test harness. */
export function formatSyncDebugState(state: SyncDebugState): string {
  const bounds = state.myBounds;
  const input = state.input;
  return [
    `mode: ${state.mode}`,
    `viewport: (${bounds.viewportX}, ${bounds.viewportY}) ${bounds.width}x${bounds.height}`,
    `focusedAt: ${bounds.focusedAt}`,
    `online: ${Object.keys(state.windows).join(', ') || 'none'}`,
    `missing: ${state.missingModes.join(', ') || 'none'}`,
    `input: left=${input.left} right=${input.right} jump=${input.jump} restart=${input.restart}`,
    `lastSnapshotAt: ${state.lastSnapshotAt ?? 'waiting'}`,
  ].join('\n');
}
