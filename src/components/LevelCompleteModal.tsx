/**
 * [Person 4 — feat/ui-story]
 * Frosted glass modal shown when Echo reaches SYNC CORE.
 */

export interface LevelCompleteModalProps {
  open: boolean;
  levelName?: string;
  clearTimeSec: number;
  onReplay: () => void;
  onNextLevel?: () => void;
}

export function LevelCompleteModal({
  open,
  levelName,
  clearTimeSec,
  onReplay,
  onNextLevel,
}: LevelCompleteModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/25 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Level Complete"
    >
      <div className="cf-glass-strong w-full max-w-sm rounded-2xl p-6 text-center">
        <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.24em] text-future">
          SYNC CORE ALIGNED
        </div>
        <h2 className="mt-1.5 font-mono text-lg font-bold tracking-[0.14em] text-ink">
          {levelName ?? 'LEVEL SYNCED'}
        </h2>

        <div className="mx-auto mt-4 inline-flex items-baseline gap-2 rounded-full border border-line bg-white/80 px-5 py-2 fragments:bg-base-alt/70">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-muted">
            CLEAR TIME
          </span>
          <span className="font-mono text-lg font-bold tabular-nums text-ink">
            {clearTimeSec.toFixed(2)}s
          </span>
        </div>

        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onReplay}
            className="rounded-full border border-line-strong bg-white/90 px-5 py-2 font-mono text-xs font-medium uppercase tracking-[0.14em] text-ink transition hover:bg-white fragments:bg-surface fragments:hover:bg-base-alt"
          >
            Replay
          </button>
          {onNextLevel ? (
            <button
              type="button"
              onClick={onNextLevel}
              className="rounded-full bg-future px-5 py-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition hover:opacity-90 fragments:text-base-alt"
            >
              Next Level →
            </button>
          ) : (
            <span className="rounded-full border border-present/40 bg-present-soft px-4 py-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-present">
              All Levels Synced
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
