import type { InputState, WindowBounds, WorldSnapshot } from '../shared/protocol';
import type { TimelineMode } from '../shared/types';
import type { SyncHandle } from './runtime';

export interface ViewportLoopOptions {
  mode: TimelineMode;
  sync: SyncHandle;
  /** PRESENT: engine state; lenses: latest onSnapshot value. */
  getSnapshot(): WorldSnapshot | null;
  /** PRESENT only. Updates engine-owned state; dt is simulation seconds. */
  step?: (input: InputState, windows: Partial<Record<TimelineMode, WindowBounds>>, dt: number) => void;
  render(snapshot: WorldSnapshot, bounds: WindowBounds): void;
  isPaused?: () => boolean;
}

export const FIXED_STEP_SECONDS = 1 / 60;

/** Owns only the game/render rAF. The caller separately owns sync.dispose(). */
export function startViewportLoop(options: ViewportLoopOptions): { dispose(): void } {
  if (options.mode === 'present' && !options.step) throw new Error('PRESENT requires a physics step callback.');
  const host = window;
  const doc = document;
  const stepMs = 1000 / 60;
  let lastTime: number | null = null;
  let accumulated = 0;
  let disposed = false;
  let frame: number;
  const resetClock = () => { lastTime = null; accumulated = 0; };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    host.cancelAnimationFrame(frame);
    doc.removeEventListener('visibilitychange', resetClock);
  };
  function tick(now: number) {
    if (disposed) return;
    try {
      const elapsed = lastTime === null ? 0 : Math.max(0, now - lastTime);
      lastTime = now;
      const snapshot = options.getSnapshot();
      if (doc.hidden || !snapshot) { resetClock(); }
      else {
        if (options.mode === 'present' && !options.isPaused?.()) {
          // Bound catch-up after a long frame; hidden time is never simulated.
          accumulated += Math.min(elapsed, stepMs * 5);
          let steps = 0;
          while (accumulated + 1e-7 >= stepMs && steps < 5 && !disposed) {
            options.step!(options.sync.getInput(), options.sync.getWindows(), FIXED_STEP_SECONDS);
            accumulated = Math.max(0, accumulated - stepMs);
            steps += 1;
          }
          const updated = options.getSnapshot();
          if (!disposed && updated) options.sync.publishSnapshot(updated);
        } else { accumulated = 0; }
        const current = options.getSnapshot();
        if (!disposed && current) options.render(current, options.sync.getMyBounds());
      }
      if (!disposed) frame = host.requestAnimationFrame(tick);
    } catch (error) {
      dispose();
      throw error;
    }
  }
  doc.addEventListener('visibilitychange', resetClock);
  frame = host.requestAnimationFrame(tick);
  return { dispose };
}
