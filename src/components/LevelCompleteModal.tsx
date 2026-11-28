/**
 * [Person 4 — feat/ui-story]
 * Modal shown when Echo reaches SYNC CORE.
 */

export interface LevelCompleteModalProps {
  open: boolean;
  clearTimeSec: number;
  onReplay: () => void;
  onNextLevel?: () => void;
}

export function LevelCompleteModal({ open, clearTimeSec, onReplay, onNextLevel }: LevelCompleteModalProps) {
  if (!open) return null;
  // TODO [P4]: Polish victory overlay & speedrun best time display.
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75">
      <div className="rounded border border-violet-400 bg-slate-950 p-6 text-center">
        <h2 className="text-lg font-bold text-violet-300">SYNC CORE REACHED</h2>
        <p className="mt-1 text-xs text-slate-300">Time: {clearTimeSec.toFixed(2)}s</p>
        <div className="mt-4 flex justify-center gap-3">
          <button onClick={onReplay} className="rounded border border-slate-500 px-3 py-1 text-xs">
            Replay
          </button>
          {onNextLevel && (
            <button onClick={onNextLevel} className="rounded bg-violet-600 px-3 py-1 text-xs font-bold">
              Next Level
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
