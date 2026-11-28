/**
 * [Person 4 — feat/ui-story]
 * Reactive bottom-bar tutorial instructions rendered inside PRESENT.exe.
 */

export interface TutorialOverlayProps {
  message: string | null;
}

export function TutorialOverlay({ message }: TutorialOverlayProps) {
  if (!message) return null;
  return (
    <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded border border-cyan-400/50 bg-slate-950/90 px-4 py-2 text-xs text-cyan-100">
      {message}
    </div>
  );
}
