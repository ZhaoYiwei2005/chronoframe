/**
 * [Person 4 — feat/ui-story]
 * Reactive bottom-bar tutorial instructions rendered inside PRESENT.exe,
 * styled after the centered frosted captions in ui-design.mp4.
 */

import type { TimelineMode } from '../shared/types';

export interface TutorialOverlayProps {
  message: string | null;
  highlightWindow?: TimelineMode;
}

const HIGHLIGHT_STYLES: Record<TimelineMode, { border: string; badge: string; label: string }> = {
  past: {
    border: 'border-past/60',
    badge: 'bg-past text-white',
    label: 'DRAG PAST -2.0s',
  },
  present: {
    border: 'border-present/60',
    badge: 'bg-present text-white',
    label: 'PRESENT 0.0s',
  },
  future: {
    border: 'border-future/60',
    badge: 'bg-future text-white',
    label: 'DRAG FUTURE +4.0s',
  },
};

export function TutorialOverlay({ message, highlightWindow }: TutorialOverlayProps) {
  if (!message) return null;
  const accent = highlightWindow ? HIGHLIGHT_STYLES[highlightWindow] : null;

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
          {accent.label}
        </span>
      )}
      <span className="font-medium leading-snug text-ink">{message}</span>
    </div>
  );
}
