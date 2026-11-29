/**
 * [Person 4 — feat/ui-story]
 * Reactive bottom-bar tutorial instructions rendered inside PRESENT.exe,
 * styled after the centered frosted captions in ui-design.mp4.
 */

import { TIMELINE_OFFSET_SEC } from '../shared/types';
import type { TimelineMode } from '../shared/types';

export interface TutorialOverlayProps {
  message: string | null;
  highlightWindow?: TimelineMode;
  offsetSec?: number;
}

const HIGHLIGHT_STYLES: Record<TimelineMode, { border: string; badge: string; verb: string }> = {
  past: {
    border: 'border-past/60',
    badge: 'bg-past text-white fragments:text-base-alt',
    verb: 'DRAG PAST',
  },
  present: {
    border: 'border-present/60',
    badge: 'bg-present text-white fragments:text-base-alt',
    verb: 'PRESENT',
  },
  future: {
    border: 'border-future/60',
    badge: 'bg-future text-white fragments:text-base-alt',
    verb: 'DRAG FUTURE',
  },
};

function formatBadgeOffset(sec: number): string {
  const sign = sec > 0 ? '+' : sec < 0 ? '-' : '';
  return `${sign}${Math.abs(sec).toFixed(1)}s`;
}

export function TutorialOverlay({ message, highlightWindow, offsetSec }: TutorialOverlayProps) {
  if (!message) return null;
  const accent = highlightWindow ? HIGHLIGHT_STYLES[highlightWindow] : null;
  const badgeOffset =
    highlightWindow !== undefined ? (offsetSec ?? TIMELINE_OFFSET_SEC[highlightWindow]) : 0;

  return (
    <div
      className={`cf-glass-strong pointer-events-none flex max-w-[92vw] items-center gap-2.5 rounded-full px-4 py-2 text-xs text-ink ${
        accent ? accent.border : 'border-line-strong'
      }`}
    >
      {accent && (
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] ${accent.badge}`}
        >
          {accent.verb} {formatBadgeOffset(badgeOffset)}
        </span>
      )}
      <span className="font-medium leading-snug text-ink">{message}</span>
    </div>
  );
}
