/**
 * [Person 4 — feat/ui-story]
 * Auto-play background story video modal (/media/intro_story.mp4) with Skip & Replay,
 * plus an animated architectural storyboard fallback matching ui-design.mp4 when video is absent.
 */

import { useEffect, useState } from 'react';

export interface StoryIntroModalProps {
  open: boolean;
  onClose: () => void;
}

interface StoryBeat {
  timeRange: string;
  eyebrow: string;
  title: string;
  caption: string;
  visual: 'kernel' | 'fracture' | 'overlap' | 'lockup';
  durationMs: number;
}

const STORY_BEATS: readonly StoryBeat[] = [
  {
    timeRange: '00:00 — 00:06',
    eyebrow: '2099 // CHRONOS KERNEL: OK',
    title: 'ONE WORLD. SYNCHRONIZED.',
    caption: 'Year 2099. Reality runs inside a single synchronized browser engine.',
    visual: 'kernel',
    durationMs: 5000,
  },
  {
    timeRange: '00:06 — 00:13',
    eyebrow: 'ERR_CLOCK_SKEW // -2.00s / +4.00s',
    title: 'THREE FRACTURED MOMENTS.',
    caption: 'A Clock-Skew Bug fractured time into three out-of-sync windows. Echo is trapped in the Present.',
    visual: 'fracture',
    durationMs: 6000,
  },
  {
    timeRange: '00:13 — 00:21',
    eyebrow: 'OPERATOR INTERVENTION',
    title: 'DRAG WINDOWS. STITCH REALITY.',
    caption: 'Echo cannot fix time from inside. Drag PAST (-2.0s) and FUTURE (+4.0s) across your desktop to overlap timelines.',
    visual: 'overlap',
    durationMs: 7000,
  },
  {
    timeRange: '00:21 — 00:25',
    eyebrow: 'PROTOCOL READY',
    title: 'CHRONOFRAME',
    caption: 'One world. Three moments. Embrace the desync.',
    visual: 'lockup',
    durationMs: 4000,
  },
];

export function StoryIntroModal({ open, onClose }: StoryIntroModalProps) {
  const [hasVideoFile, setHasVideoFile] = useState<boolean | null>(null);
  const [beatIndex, setBeatIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setBeatIndex(0);
      return;
    }
    if (hasVideoFile !== null) return;

    let cancelled = false;
    fetch('/media/intro_story.mp4', { method: 'HEAD' })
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
    if (!open || hasVideoFile !== false) return;

    const currentBeat = STORY_BEATS[beatIndex];
    const timer = window.setTimeout(() => {
      if (beatIndex + 1 < STORY_BEATS.length) {
        setBeatIndex((prev) => prev + 1);
      } else {
        onClose();
      }
    }, currentBeat.durationMs);

    return () => window.clearTimeout(timer);
  }, [open, hasVideoFile, beatIndex, onClose]);

  if (!open) return null;

  const beat = STORY_BEATS[beatIndex];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Chronoframe Story Intro"
      onClick={onClose}
    >
      <div
        className="cf-glass-strong relative w-full max-w-3xl overflow-hidden rounded-2xl p-6 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
            <span className="ml-2 font-mono text-[11px] uppercase tracking-[0.22em] text-ink-muted">
              TRANSMISSION // INTRO STORY
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-line-strong bg-white/80 px-4 py-1.5 text-xs font-medium tracking-wider text-ink transition hover:bg-white"
          >
            Skip Intro
          </button>
        </div>

        {hasVideoFile === true ? (
          <div className="overflow-hidden rounded-xl border border-line bg-slate-950">
            <video
              src="/media/intro_story.mp4"
              autoPlay
              playsInline
              controls
              onEnded={onClose}
              onError={() => setHasVideoFile(false)}
              className="aspect-video w-full object-cover"
            />
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-xl border border-line bg-gradient-to-b from-[#f7f6f2] to-[#e9e7df] p-6">
            <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.2em] text-ink-muted">
              <span>{beat.eyebrow}</span>
              <span>{beat.timeRange}</span>
            </div>

            {/* Minimalist architectural visual stage matching ui-design.mp4 */}
            <div className="relative my-6 flex h-56 items-center justify-center overflow-hidden rounded-xl border border-line bg-white/55">
              {beat.visual === 'kernel' && (
                <div className="flex flex-col items-center gap-3">
                  <div className="flex h-28 w-52 items-center justify-center rounded-xl border border-present/40 bg-present-soft shadow-sm">
                    <div className="flex flex-col items-center gap-2">
                      <div className="h-7 w-7 rounded-md border-2 border-ink bg-white shadow-sm" />
                      <span className="font-mono text-[11px] font-semibold tracking-[0.22em] text-present">
                        PRESENT · 0.00s
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {beat.visual === 'fracture' && (
                <div className="flex items-center justify-center gap-4 px-4">
                  <div className="cf-float flex h-28 w-36 flex-col justify-between rounded-xl border border-past/50 bg-past-soft p-3">
                    <span className="font-mono text-[10px] font-semibold tracking-widest text-past">PAST -2.0s</span>
                    <div className="h-2 w-full rounded bg-past/40" />
                  </div>
                  <div className="flex h-36 w-48 flex-col justify-between rounded-xl border border-present/60 bg-present-soft p-3 shadow-md">
                    <span className="font-mono text-[10px] font-semibold tracking-widest text-present">PRESENT 0.0s</span>
                    <div className="mx-auto h-8 w-6 rounded border-2 border-ink bg-white" />
                    <div className="h-2 w-full rounded bg-present/40" />
                  </div>
                  <div className="cf-float flex h-28 w-36 flex-col justify-between rounded-xl border border-future/50 bg-future-soft p-3">
                    <span className="font-mono text-[10px] font-semibold tracking-widest text-future">FUTURE +4.0s</span>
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
                    <span className="font-mono text-[10px] font-bold tracking-widest text-past">PAST BRIDGE</span>
                  </div>
                  <div className="cf-float absolute right-2 top-5 flex h-24 w-32 items-center justify-center rounded-xl border-2 border-future bg-future-soft backdrop-blur-sm">
                    <span className="font-mono text-[10px] font-bold tracking-widest text-future">FUTURE GATE</span>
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
                      idx === beatIndex ? 'w-7 bg-present' : 'w-2 bg-slate-300 hover:bg-slate-400'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                {beatIndex + 1 < STORY_BEATS.length ? (
                  <button
                    type="button"
                    onClick={() => setBeatIndex((prev) => prev + 1)}
                    className="rounded-full border border-line-strong bg-white px-4 py-1.5 text-xs font-medium text-ink transition hover:bg-slate-50"
                  >
                    Next →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full bg-present px-5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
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
