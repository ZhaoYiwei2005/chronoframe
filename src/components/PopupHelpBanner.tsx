/**
 * [Person 4 — feat/ui-story]
 * Fallback banner if Chrome blocks one or more popups on Launch All click.
 */

import type { TimelineMode } from '../shared/types';

export interface PopupHelpBannerProps {
  blockedModes: TimelineMode[];
  onRetryAll: () => void;
  onOpenMode?: (mode: TimelineMode) => void;
}

const MODE_LABELS: Record<TimelineMode, string> = {
  past: 'PAST.exe (-2.0s)',
  present: 'PRESENT.exe (0.0s)',
  future: 'FUTURE.exe (+4.0s)',
};

export function PopupHelpBanner({ blockedModes, onRetryAll, onOpenMode }: PopupHelpBannerProps) {
  if (blockedModes.length === 0) return null;

  return (
    <div className="cf-glass mx-auto mt-5 max-w-xl rounded-2xl border-past/50 bg-past-soft/80 p-4 text-left">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-past">
            Pop-ups Blocked ({blockedModes.map((m) => m.toUpperCase()).join(', ')})
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink">
            Click the <strong>blocked pop-up icon</strong> in Chrome&apos;s address bar → select{' '}
            <strong>Always allow pop-ups and redirects</strong> → then click{' '}
            <strong>Retry All</strong> or open each window individually below.
          </p>
        </div>
        <button
          type="button"
          onClick={onRetryAll}
          className="shrink-0 rounded-full bg-past px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
        >
          Retry All 3 Windows
        </button>
      </div>

      {onOpenMode && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-past/20 pt-3">
          <span className="font-mono text-[10px] uppercase tracking-widest text-ink-muted">
            Open individually:
          </span>
          {blockedModes.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onOpenMode(mode)}
              className="rounded-full border border-line-strong bg-white/85 px-3 py-1 font-mono text-[11px] font-medium text-ink transition hover:bg-white"
            >
              Open {MODE_LABELS[mode]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
