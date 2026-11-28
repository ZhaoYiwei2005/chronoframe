/**
 * [Person 4 — feat/ui-story]
 * Launch Hub (/): Title screen, Story Intro trigger, one-click "Launch All 3 Windows",
 * popup help fallback, and Level Select.
 */

export function LaunchHub() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#0a0d12] p-8 text-center text-slate-100">
      <h1 className="text-4xl font-bold tracking-widest text-cyan-300">CHRONOFRAME</h1>
      <p className="mt-2 text-sm text-slate-400">
        Embrace the desync — Phase 0 Skeleton Ready. See PLAN.md for tasks.
      </p>
      {/* TODO [P4]: Wire StoryIntroModal, Launch All 3 Windows button (launchAllWindows), PopupHelpBanner, and Level Select. */}
    </main>
  );
}
