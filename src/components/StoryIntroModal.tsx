/**
 * [Person 4 — feat/ui-story]
 * Auto-play background story video modal (/media/intro_story.mp4) with Skip & Replay,
 * plus an animated architectural storyboard fallback matching ui-design.mp4 when video is absent.
 */

import { useEffect, useState } from 'react';

const INTRO_VIDEO_URL = `${import.meta.env.BASE_URL}media/intro_story.mp4`;

export interface StoryIntroModalProps {
  open: boolean;
  onClose: () => void;
  /** 'auto' plays video when available; 'video' prefers video; 'storyboard' shows the 4-beat guide. */
  mode?: 'auto' | 'video' | 'storyboard';
}

interface StoryBeat {
  timeRange: string;
  eyebrow: string;
  title: string;
  caption: string;
  visual: 'kernel' | 'fracture' | 'overlap' | 'lockup';
}

const STORY_BEATS: readonly StoryBeat[] = [
  {
    timeRange: '01 / 04',
    eyebrow: 'CHRONOS KERNEL // SYNCED',
    title: 'ONE WORLD. SYNCHRONIZED.',
    caption: 'Reality runs inside a single synchronized browser world.',
    visual: 'kernel',
  },
  {
    timeRange: '02 / 04',
    eyebrow: 'ERR_CLOCK_SKEW // OUT OF SYNC',
    title: 'THREE FRACTURED MOMENTS.',
    caption: 'A Clock-Skew Bug fractured time into three out-of-sync windows. Echo is trapped in the Present.',
    visual: 'fracture',
  },
  {
    timeRange: '03 / 04',
    eyebrow: 'OPERATOR INTERVENTION',
    title: 'DRAG WINDOWS. STITCH REALITY.',
    caption: 'Echo cannot fix time from inside. Drag PAST and FUTURE windows across your desktop to overlap timelines.',
    visual: 'overlap',
  },
  {
    timeRange: '04 / 04',
    eyebrow: 'PROTOCOL READY',
    title: 'CHRONOFRAME',
    caption: 'One world. Three moments. Embrace the desync.',
    visual: 'lockup',
  },
];

export function StoryIntroModal({ open, onClose, mode = 'auto' }: StoryIntroModalProps) {
  const [hasVideoFile, setHasVideoFile] = useState<boolean | null>(null);
  const [beatIndex, setBeatIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setBeatIndex(0);
      return;
    }
    if (mode === 'storyboard' || hasVideoFile !== null) return;

    let cancelled = false;
    fetch(INTRO_VIDEO_URL, { method: 'HEAD' })
      .then((res) => {
        if (cancelled) return;
        const ct = res.headers.get('content-type') ?? '';
        setHasVideoFile(res.ok && ct.startsWith('video/'));
      })
      .catch(() => {
        if (!cancelled) setHasVideoFile(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, hasVideoFile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const beat = STORY_BEATS[beatIndex];
  const showVideo = mode !== 'storyboard' && hasVideoFile === true;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Chronoframe Story Intro"
      onClick={onClose}
    >
      <div
        className="cf-glass-strong relative w-full max-w-3xl overflow-hidden rounded-2xl px-6 pb-6 pt-12 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute left-3.5 top-3 z-10 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-white/85 font-mono text-sm leading-none text-ink transition hover:bg-white fragments:bg-surface fragments:hover:bg-base-alt"
        >
          ×
        </button>
        {showVideo ? (
          <div className="overflow-hidden rounded-xl border border-line bg-slate-950">
            <video
              src={INTRO_VIDEO_URL}
              autoPlay
              playsInline
              controls
              onEnded={onClose}
              onError={() => setHasVideoFile(false)}
              className="aspect-video w-full object-cover"
            />
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-xl border border-line bg-gradient-to-b from-[#f7f6f2] to-[#e9e7df] p-6 fragments:from-base fragments:to-base-alt">
            <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.2em] text-ink-muted">
              <span>{beat.eyebrow}</span>
              <span>{beat.timeRange}</span>
            </div>

            {/* Minimalist architectural visual stage matching ui-design.mp4 */}
            <div className="relative my-6 flex h-56 items-center justify-center overflow-hidden rounded-xl border border-line bg-white/55 fragments:bg-base-alt/55">
              {beat.visual === 'kernel' && (
                <div className="flex flex-col items-center gap-3">
                  <div className="flex h-28 w-52 items-center justify-center rounded-xl border border-present/40 bg-present-soft shadow-sm">
                    <div className="flex flex-col items-center gap-2">
                      <div className="h-7 w-7 rounded-md border-2 border-ink bg-white shadow-sm fragments:bg-base-alt" />
                      <span className="font-mono text-[11px] font-semibold tracking-[0.22em] text-present">
                        PRESENT
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {beat.visual === 'fracture' && (
                <div className="flex items-center justify-center gap-4 px-4">
                  <div className="cf-float flex h-28 w-36 flex-col justify-between rounded-xl border border-past/50 bg-past-soft p-3">
                    <span className="font-mono text-[10px] font-semibold tracking-widest text-past">PAST · -Δt</span>
                    <div className="h-2 w-full rounded bg-past/40" />
                  </div>
                  <div className="flex h-36 w-48 flex-col justify-between rounded-xl border border-present/60 bg-present-soft p-3 shadow-md">
                    <span className="font-mono text-[10px] font-semibold tracking-widest text-present">PRESENT</span>
                    <div className="mx-auto h-8 w-6 rounded border-2 border-ink bg-white fragments:bg-base-alt" />
                    <div className="h-2 w-full rounded bg-present/40" />
                  </div>
                  <div className="cf-float flex h-28 w-36 flex-col justify-between rounded-xl border border-future/50 bg-future-soft p-3">
                    <span className="font-mono text-[10px] font-semibold tracking-widest text-future">FUTURE · +Δt</span>
                    <div className="h-2 w-full rounded bg-future/40" />
                  </div>
                </div>
              )}

              {beat.visual === 'overlap' && (
                <div className="relative h-40 w-80">
                  <div className="absolute inset-x-10 inset-y-3 flex items-end justify-center rounded-xl border border-present/50 bg-present-soft p-3">
                    <span className="font-mono text-[10px] tracking-widest text-present">PRESENT</span>
                  </div>
                  <div className="cf-float absolute left-2 top-5 flex h-24 w-32 items-center justify-center rounded-xl border-2 border-past bg-past-soft backdrop-blur-sm">
                    <span className="font-mono text-[10px] font-bold tracking-widest text-past">PAST LENS</span>
                  </div>
                  <div className="cf-float absolute right-2 top-5 flex h-24 w-32 items-center justify-center rounded-xl border-2 border-future bg-future-soft backdrop-blur-sm">
                    <span className="font-mono text-[10px] font-bold tracking-widest text-future">FUTURE LENS</span>
                  </div>
                </div>
              )}

              {beat.visual === 'lockup' && (
                <div className="text-center">
                  <div className="font-mono text-3xl font-bold tracking-[0.28em] text-ink">CHRONOFRAME</div>
                  <div className="mt-2 font-mono text-xs uppercase tracking-[0.24em] text-present">
                    ONE WORLD · THREE MOMENTS
                  </div>
                </div>
              )}
            </div>

            <div className="text-center">
              <h2 className="text-base font-semibold tracking-[0.18em] text-ink">{beat.title}</h2>
              <p className="mx-auto mt-2 max-w-xl text-sm text-ink-muted">{beat.caption}</p>
            </div>

            {/* Interactive beat navigation + timeline dots */}
            <div className="mt-6 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {STORY_BEATS.map((item, idx) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => setBeatIndex(idx)}
                    aria-label={`Story beat ${idx + 1}`}
                    className={`h-2 rounded-full transition-all ${
                      idx === beatIndex ? 'w-7 bg-present' : 'w-2 bg-slate-300 hover:bg-slate-400 fragments:bg-line-strong'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={beatIndex === 0}
                  onClick={() => setBeatIndex((prev) => Math.max(0, prev - 1))}
                  className={`rounded-full border border-line-strong bg-white px-4 py-1.5 text-xs font-medium text-ink transition fragments:bg-surface ${
                    beatIndex === 0
                      ? 'cursor-not-allowed opacity-40'
                      : 'cursor-pointer hover:bg-slate-50 fragments:hover:bg-base-alt'
                  }`}
                >
                  ← Back
                </button>
                {beatIndex + 1 < STORY_BEATS.length ? (
                  <button
                    type="button"
                    onClick={() => setBeatIndex((prev) => prev + 1)}
                    className="cursor-pointer rounded-full border border-line-strong bg-white px-4 py-1.5 text-xs font-medium text-ink transition hover:bg-slate-50 fragments:bg-surface fragments:hover:bg-base-alt"
                  >
                    Next →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="cursor-pointer rounded-full bg-present px-5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 fragments:text-base-alt"
                  >
                    Enter Launch Hub
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
