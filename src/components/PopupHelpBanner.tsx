/**
 * [Person 4 — feat/ui-story]
 * Fallback banner if Chrome blocks one or more popups on Launch All click.
 */

import { getTimelineOffset, isWindowEnabled } from '../shared/types';
import type { LevelConfig, TimelineMode } from '../shared/types';

export interface PopupHelpBannerProps {
  blockedModes: TimelineMode[];
  onRetryAll: () => void;
  onOpenMode?: (mode: TimelineMode) => void;
  level?: LevelConfig;
}

const MODES: readonly TimelineMode[] = ['past', 'present', 'future'];

export function PopupHelpBanner({ blockedModes, onRetryAll, onOpenMode, level }: PopupHelpBannerProps) {
  const enabledModes = MODES.filter(mode => isWindowEnabled(level, mode));
  const blockedEnabledModes = blockedModes.filter(mode => isWindowEnabled(level, mode));
  if (blockedEnabledModes.length === 0) return null;

  const modeLabel = (mode: TimelineMode) => {
    const offset = getTimelineOffset(level, mode);
    return `${mode.toUpperCase()}.exe (${offset > 0 ? '+' : ''}${offset.toFixed(1)}s)`;
  };

  return (
    <div className="cf-glass mx-auto mt-5 max-w-xl rounded-2xl border-past/50 bg-past-soft/80 p-4 text-left">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-past">
            Pop-ups Blocked ({blockedEnabledModes.map((m) => m.toUpperCase()).join(', ')})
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
          className="shrink-0 rounded-full bg-past px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 fragments:text-base-alt"
        >
          Retry All {enabledModes.length} Windows
        </button>
      </div>

      {onOpenMode && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-past/20 pt-3">
          <span className="font-mono text-[10px] uppercase tracking-widest text-ink-muted">
            Open individually:
          </span>
          {blockedEnabledModes.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onOpenMode(mode)}
              className="rounded-full border border-line-strong bg-white/85 px-3 py-1 font-mono text-[11px] font-medium text-ink transition hover:bg-white fragments:bg-surface fragments:hover:bg-surface-strong"
            >
              Open {modeLabel(mode)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
