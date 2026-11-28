/**
 * [Person 4 — feat/ui-story]
 * Fallback banner if Chrome blocks one or more popups on first Launch All click.
 */

import { TimelineMode } from '../shared/types';

export interface PopupHelpBannerProps {
  blockedModes: TimelineMode[];
  onRetryAll: () => void;
}

export function PopupHelpBanner({ blockedModes, onRetryAll }: PopupHelpBannerProps) {
  if (blockedModes.length === 0) return null;
  // TODO [P4]: Style Chrome popup-permission guide + Retry & individual launch buttons.
  return (
    <div className="mt-4 rounded border border-amber-400/60 bg-amber-950/40 p-3 text-xs text-amber-200">
      Pop-ups blocked ({blockedModes.join(', ')}). Allow pop-ups in Chrome and{' '}
      <button onClick={onRetryAll} className="underline">
        retry
      </button>
      .
    </div>
  );
}
