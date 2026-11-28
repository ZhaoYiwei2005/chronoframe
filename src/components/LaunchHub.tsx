/**
 * [Person 4 — feat/ui-story]
 * Launch Hub (/): Architectural frosted-glass title screen styled after ui-design.mp4,
 * Story Intro trigger, one-click "Launch All 3 Windows", popup help fallback, and Level Select.
 */

import { useCallback, useEffect, useState } from 'react';
import { getTimelineOffset, isWindowEnabled } from '../shared/types';
import type { TimelineMode } from '../shared/types';
import { LEVELS, getLevelById } from '../levels';
import { SyncChannel, launchAllWindows, launchWindow } from '../sync';
import { PopupHelpBanner } from './PopupHelpBanner';
import { StoryIntroModal } from './StoryIntroModal';
import { hasSeenIntro, markIntroSeen } from './storage';

const ONLINE_EXPIRY_MS = 3000;

function formatOffsetClock(seconds: number): string {
  const sign = seconds < 0 ? '-' : '+';
  return `${sign}${Math.abs(seconds).toFixed(2).padStart(5, '0')}`;
}

function formatOffsetLabel(seconds: number): string {
  const sign = seconds < 0 ? '-' : '+';
  return `${sign}${Math.abs(seconds).toFixed(1)}s`;
}

export function LaunchHub() {
  const [selectedLevelId, setSelectedLevelId] = useState<string>(LEVELS[0]?.id ?? 'level-1');
  const [introOpen, setIntroOpen] = useState<boolean>(() => !hasSeenIntro());
  const [blockedModes, setBlockedModes] = useState<TimelineMode[]>([]);
  const [onlineModes, setOnlineModes] = useState<Partial<Record<TimelineMode, number>>>({});
  const selectedLevel = getLevelById(selectedLevelId);
  const pastEnabled = isWindowEnabled(selectedLevel, 'past');
  const futureEnabled = isWindowEnabled(selectedLevel, 'future');
  const pastOffset = getTimelineOffset(selectedLevel, 'past');
  const futureOffset = getTimelineOffset(selectedLevel, 'future');
  const enabledModes = (['past', 'present', 'future'] as const).filter((m) =>
    isWindowEnabled(selectedLevel, m)
  );

  // Read-only online window registry (never calls startSync('present') from Hub).
  useEffect(() => {
    const channel = new SyncChannel();
    const unsubscribe = channel.subscribe((msg) => {
      if (msg.type === 'WINDOW_BOUNDS') {
        const mode = msg.payload.mode;
        setOnlineModes((prev) => ({ ...prev, [mode]: Date.now() }));
        setBlockedModes((prev) => prev.filter((m) => m !== mode));
      } else if (msg.type === 'WINDOW_CLOSED') {
        setOnlineModes((prev) => {
          const next = { ...prev };
          delete next[msg.mode];
          return next;
        });
      }
    });

    const timer = window.setInterval(() => {
      const now = Date.now();
      setOnlineModes((prev) => {
        let changed = false;
        const next: Partial<Record<TimelineMode, number>> = {};
        for (const mode of ['past', 'present', 'future'] as const) {
          const seenAt = prev[mode];
          if (seenAt !== undefined && now - seenAt < ONLINE_EXPIRY_MS) {
            next[mode] = seenAt;
          } else if (seenAt !== undefined) {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);

    return () => {
      window.clearInterval(timer);
      unsubscribe();
      channel.close();
    };
  }, []);

  const activeModesList = (['past', 'present', 'future'] as const).filter(
    (m) => onlineModes[m] !== undefined
  );

  const handleLaunchAll = useCallback(() => {
    const result = launchAllWindows(selectedLevelId, { activeModes: activeModesList });
    setBlockedModes(result.blocked);
  }, [selectedLevelId, activeModesList]);

  const handleOpenSingle = useCallback(
    (mode: TimelineMode) => {
      const otherActiveModes = activeModesList.filter((m) => m !== mode);
      const ok = launchWindow(mode, selectedLevelId, { activeModes: otherActiveModes });
      if (ok) {
        setBlockedModes((prev) => prev.filter((m) => m !== mode));
      } else {
        setBlockedModes((prev) => (prev.includes(mode) ? prev : [...prev, mode]));
      }
    },
    [selectedLevelId, activeModesList]
  );

  const handleSelectLevel = useCallback(
    (levelId: string) => {
      setSelectedLevelId(levelId);
      if (onlineModes.present !== undefined) {
        const ch = new SyncChannel();
        try {
          ch.send({ type: 'LOAD_LEVEL', levelId });
        } finally {
          ch.close();
        }
      }
    },
    [onlineModes.present]
  );

  const handleCloseIntro = useCallback(() => {
    markIntroSeen();
    setIntroOpen(false);
  }, []);

  return (
    <main className="relative flex h-screen flex-col items-center justify-between overflow-y-auto px-6 py-8 text-center">
      {/* Top tracked architectural caption */}
      <header className="font-mono text-[11px] uppercase tracking-[0.28em] text-ink-muted">
        ONE WORLD &nbsp;·&nbsp; THREE MOMENTS &nbsp;·&nbsp; OUT OF SYNC
      </header>

      {/* Center frosted showcase inspired by ui-design.mp4 */}
      <section className="my-auto flex w-full max-w-5xl flex-col items-center py-6">
        <div className="mb-8 flex w-full flex-col items-center justify-center gap-4 md:flex-row md:items-center md:gap-5">
          {/* PAST preview card */}
          <button
            type="button"
            disabled={!pastEnabled}
            onClick={() => handleOpenSingle('past')}
            className={`cf-glass order-2 hidden h-36 w-52 flex-col justify-between rounded-2xl p-3 text-left transition md:order-1 md:flex ${
              pastEnabled
                ? 'cf-float cursor-pointer border-past/50 bg-[#f7ebd8]/85 hover:scale-[1.02]'
                : 'cursor-not-allowed border-slate-300/60 bg-slate-100/70 opacity-60'
            }`}
          >
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span
                className={`font-semibold tracking-[0.16em] ${
                  pastEnabled ? 'text-past' : 'text-ink-muted'
                }`}
              >
                {pastEnabled ? `PAST \u00A0${formatOffsetLabel(pastOffset)}` : 'PAST \u00A0OFF'}
              </span>
              <span className="text-ink-muted">
                {pastEnabled ? formatOffsetClock(pastOffset) : '--.--'}
              </span>
            </div>
            <div
              className={`rounded-lg border px-2.5 py-2 ${
                pastEnabled ? 'border-past/30 bg-white/65' : 'border-slate-200 bg-white/45'
              }`}
            >
              <div
                className={`font-mono text-[10px] font-semibold ${
                  pastEnabled ? 'text-past' : 'text-ink-muted'
                }`}
              >
                {!pastEnabled
                  ? 'DISABLED HERE'
                  : selectedLevel.movingPlatforms?.length
                    ? 'MISSED RIDE'
                    : 'SOLID BRIDGE'}
              </div>
              <div className="mt-0.5 text-[10px] text-ink-muted">
                {!pastEnabled
                  ? 'Unavailable in Quantum Strike'
                  : selectedLevel.movingPlatforms?.length
                    ? 'Catch the departed shuttle in Past'
                    : 'Cross before crumble catches up'}
              </div>
            </div>
            <div
              className={`h-1 w-full rounded-full ${pastEnabled ? 'bg-past/30' : 'bg-slate-300/50'}`}
            />
          </button>

          {/* Center PRESENT card */}
          <button
            type="button"
            onClick={() => handleOpenSingle('present')}
            className="cf-glass-strong order-1 flex h-48 w-full max-w-sm cursor-pointer flex-col justify-between rounded-2xl border-present/40 bg-gradient-to-b from-white/85 to-[#dce7e7]/80 p-5 text-center transition hover:scale-[1.01] md:order-2"
          >
            <div className="flex items-center justify-between">
              <div className="flex gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-400/70" />
                <span className="h-2 w-2 rounded-full bg-amber-400/70" />
                <span className="h-2 w-2 rounded-full bg-emerald-400/70" />
              </div>
              <span className="font-mono text-[10px] font-semibold tracking-[0.2em] text-present">
                PRESENT &nbsp; 0.00s
              </span>
              <span className="font-mono text-[10px] text-ink-muted">00.00</span>
            </div>
            <div className="my-auto flex flex-col items-center gap-1.5 px-2">
              <h1 className="font-mono text-2xl font-bold tracking-[0.24em] text-ink">
                CHRONOFRAME
              </h1>
              <p className="text-xs leading-relaxed text-ink-muted">
                Drag time windows across your desktop to stitch reality together.
              </p>
            </div>
            <div className="h-1.5 w-full rounded-full bg-present/25" />
          </button>

          {/* FUTURE preview card */}
          <button
            type="button"
            onClick={() => handleOpenSingle('future')}
            className="cf-glass cf-float order-3 hidden h-36 w-52 cursor-pointer flex-col justify-between rounded-2xl border-future/50 bg-[#ede8f7]/85 p-3 text-left transition hover:scale-[1.02] md:flex"
          >
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="font-semibold tracking-[0.16em] text-future">
                FUTURE &nbsp;{formatOffsetLabel(futureOffset)}
              </span>
              <span className="text-ink-muted">{formatOffsetClock(futureOffset)}</span>
            </div>
            <div className="rounded-lg border border-future/30 bg-white/65 px-2.5 py-2">
              <div className="font-mono text-[10px] font-semibold text-future">
                {selectedLevel.quantumZones?.length ? 'OBSERVATION' : 'PHASE SHIFT'}
              </div>
              <div className="mt-0.5 text-[10px] text-ink-muted">
                {selectedLevel.quantumZones?.length
                  ? `Collapse pairs ${formatOffsetLabel(futureOffset)} ahead`
                  : `Align timelines ${formatOffsetLabel(futureOffset)} ahead`}
              </div>
            </div>
            <div className="h-1 w-full rounded-full bg-future/30" />
          </button>
        </div>

        {/* Level selector */}
        <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
          {LEVELS.map((lvl) => {
            const active = lvl.id === selectedLevelId;
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => handleSelectLevel(lvl.id)}
                className={`cursor-pointer rounded-full px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.16em] transition ${
                  active
                    ? 'border border-present bg-white font-semibold text-present shadow-sm'
                    : 'border border-line bg-white/60 text-ink-muted hover:bg-white hover:text-ink'
                }`}
              >
                {lvl.name}
              </button>
            );
          })}
        </div>

        {/* Primary CTAs */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleLaunchAll}
            className="cursor-pointer rounded-full bg-ink px-7 py-3 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-white shadow-lg transition hover:bg-slate-800 active:scale-[0.99]"
          >
            {enabledModes.length === 3
              ? 'Launch All 3 Windows'
              : `Launch ${enabledModes.length} Windows`}
          </button>
          <button
            type="button"
            onClick={() => setIntroOpen(true)}
            className="cf-glass cursor-pointer rounded-full px-5 py-3 font-mono text-xs font-medium uppercase tracking-[0.16em] text-ink transition hover:bg-white"
          >
            Replay Story
          </button>
        </div>

        <PopupHelpBanner
          blockedModes={blockedModes}
          onRetryAll={handleLaunchAll}
          onOpenMode={handleOpenSingle}
        />
      </section>

      {/* Signature bottom floating pill bar from ui-design.mp4 */}
      <footer className="cf-glass-strong flex flex-wrap items-center justify-center gap-5 rounded-full px-6 py-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              pastEnabled && onlineModes.past !== undefined ? 'bg-past' : 'bg-slate-300'
            }`}
          />
          <div className="text-left">
            <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-ink-muted">PAST</div>
            <div className="font-mono text-xs font-semibold tabular-nums text-ink">
              {pastEnabled ? formatOffsetClock(pastOffset) : 'OFF'}
            </div>
          </div>
        </div>

        <div className="h-5 w-px bg-line" />

        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              onlineModes.present !== undefined ? 'bg-present' : 'bg-slate-300'
            }`}
          />
          <div className="text-left">
            <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-ink-muted">NOW</div>
            <div className="font-mono text-xs font-semibold tabular-nums text-ink">00.00</div>
          </div>
        </div>

        <div className="h-5 w-px bg-line" />

        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              futureEnabled && onlineModes.future !== undefined ? 'bg-future' : 'bg-slate-300'
            }`}
          />
          <div className="text-left">
            <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-ink-muted">FUTURE</div>
            <div className="font-mono text-xs font-semibold tabular-nums text-ink">
              {futureEnabled ? formatOffsetClock(futureOffset) : 'OFF'}
            </div>
          </div>
        </div>

        <div className="h-5 w-px bg-line" />

        <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-muted">
          {enabledModes.every((m) => onlineModes[m] !== undefined)
            ? `ALL ${enabledModes.length} ACTIVE`
            : enabledModes.some((m) => onlineModes[m] !== undefined)
              ? `${enabledModes.filter((m) => onlineModes[m] !== undefined).length}/${enabledModes.length} ONLINE`
              : 'READY'}
        </div>
      </footer>

      <StoryIntroModal open={introOpen} onClose={handleCloseIntro} />
    </main>
  );
}
