/**
 * [Person 4 — feat/ui-story]
 * Game viewport container for ?mode=past | present | future.
 * Hosts the 60 FPS <canvas> ref and connects src/sync + src/engine.
 */

import { useRef } from 'react';
import { TimelineMode } from '../shared/types';

export interface GameViewportProps {
  mode: TimelineMode;
}

export function GameViewport({ mode }: GameViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // TODO [P1/P2/P4]: Attach SyncChannel, requestAnimationFrame loop, physics (in present), and renderer.
  const badge = mode === 'past' ? 'PAST.exe -2.0s' : mode === 'future' ? 'FUTURE.exe +2.0s' : 'PRESENT.exe 0.0s';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0a0d12]">
      <div className="pointer-events-none absolute left-3 top-2 z-10 rounded bg-black/70 px-2 py-1 text-xs font-bold text-slate-100">
        {badge}
      </div>
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
