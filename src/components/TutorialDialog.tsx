import type { TutorialStep } from '../shared/types';

export interface TutorialDialogProps {
  step: TutorialStep;
  stepNumber: number;
  stepCount: number;
}

const STEP_TITLES: Partial<Record<TutorialStep['trigger'], string>> = {
  START: 'Bring the platform back',
  PAST_OVER_DOCK: 'Step into the past',
  BOARDING_PAUSE: 'Get ready to ride',
  ON_MOVING_PLATFORM: 'Carry your crossing with you',
  CROSSED_PIT: 'Reach the Sync Core',
};

/** Automatic guidance must never steal focus from the PAST window supporting Echo. */
export function TutorialDialog({ step, stepNumber, stepCount }: TutorialDialogProps) {
  return (
    <aside aria-label="Past window tutorial" className="pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-4">
      <section
        role="status"
        aria-labelledby="past-tutorial-title"
        className="cf-glass-strong w-full max-w-[560px] rounded-2xl border-past/40 p-5 text-ink shadow-lg"
      >
        <div className="flex items-center justify-between gap-3 font-mono text-[12px] font-semibold uppercase tracking-[0.12em] text-past">
          <span>Operator guide · PAST training</span>
          <span>{stepNumber}/{stepCount}</span>
        </div>
        <h2 id="past-tutorial-title" className="mt-2 text-[20px] font-semibold text-ink">
          {STEP_TITLES[step.trigger] ?? 'Your next step'}
        </h2>
        <p className="mt-2 text-[18px] leading-relaxed text-ink">
          {step.message}
        </p>
        <p className="mt-3 font-mono text-[12px] leading-relaxed text-ink-muted">
          Move: A / D · Jump: W / ↑ / Space
        </p>
      </section>
    </aside>
  );
}
