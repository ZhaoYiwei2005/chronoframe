/**
 * [Person 4 — feat/ui-story]
 * Auto-play background story video modal (/media/intro_story.mp4) with Skip & Replay.
 */

export interface StoryIntroModalProps {
  open: boolean;
  onClose: () => void;
}

export function StoryIntroModal({ open, onClose }: StoryIntroModalProps) {
  if (!open) return null;
  // TODO [P4]: Render <video src="/media/intro_story.mp4" autoPlay controls /> + Skip button.
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80">
      <button onClick={onClose} className="rounded border border-cyan-400 px-4 py-2 text-cyan-300">
        Skip Intro
      </button>
    </div>
  );
}
