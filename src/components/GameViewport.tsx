/**
 * [Person 4 — feat/ui-story]
 * Game viewport container for ?mode=past | present | future.
 * Full-bleed <canvas> ensures 0px desktop coordinate alignment with P1 sync + P2 engine.
 * Chrome & floating timeline pill bar follow ui-design.mp4.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { getTimelineOffset, isWindowCursed, isWindowEnabled } from '../shared/types';
import type { LevelConfig, TimelineMode } from '../shared/types';
import type { InputState, WindowBounds, WorldSnapshot } from '../shared/protocol';
import { LEVELS, getLevelById } from '../levels';
import {
  createInitialSnapshot,
  isMuted,
  notifyPresentClosed,
  processGameAudio,
  renderFrame,
  startBgm,
  stepPhysics,
  stopBgm,
  toggleMute,
  unlockAudio,
} from '../engine';
import type { RenderSkin } from '../engine/renderer';
import {
  SyncChannel,
  launchWindow,
  resizeWindowToLevel,
  startSync,
  startViewportLoop,
} from '../sync';
import type { SyncHandle } from '../sync';
import { isMockMode, mockBounds, mockSnapshot } from './dev/mockData';
import { LevelCompleteModal } from './LevelCompleteModal';
import { TutorialDialog } from './TutorialDialog';
import { useUiTheme } from './uiTheme';

export interface GameViewportProps {
  mode: TimelineMode;
}

interface HudState {
  levelId: string;
  worldTime: number;
  activeTutorialId: string | null;
  levelCleared: boolean;
  hasSnapshot: boolean;
}

const MODE_META: Record<
  TimelineMode,
  { title: string; textClass: string; dotClass: string; borderClass: string }
> = {
  past: {
    title: 'PAST',
    textClass: 'text-past',
    dotClass: 'bg-past',
    borderClass: 'border-past/35',
  },
  present: {
    title: 'PRESENT',
    textClass: 'text-present',
    dotClass: 'bg-present',
    borderClass: 'border-present/35',
  },
  future: {
    title: 'FUTURE',
    textClass: 'text-future',
    dotClass: 'bg-future',
    borderClass: 'border-future/35',
  },
};

const CURSED_FUTURE_META = {
  title: 'FUTURE',
  textClass: 'text-cursed',
  dotClass: 'bg-cursed',
  borderClass: 'border-cursed/35',
};

const FRAGMENTS_HEADER_CLASS: Record<TimelineMode | 'cursed', string> = {
  past: 'cf-frag-header--past',
  present: 'cf-frag-header--present',
  future: 'cf-frag-header--future',
  cursed: 'cf-frag-header--cursed',
};

function formatOffsetBadge(seconds: number): string {
  const sign = seconds > 0 ? '+' : seconds < 0 ? '-' : '';
  return `${sign}${Math.abs(seconds).toFixed(2)}s`;
}

function readInitialLevelId(): string {
  const param = new URLSearchParams(window.location.search).get('levelId');
  return getLevelById(param ?? LEVELS[0]?.id ?? 'level-1').id;
}

function computeCenteredAnchor(
  level: LevelConfig,
  bounds?: WindowBounds
): { x: number; y: number } {
  if (!bounds) return { ...level.worldOrigin };
  return {
    x: Math.round(bounds.viewportX + (bounds.width - level.worldWidth) / 2),
    y: Math.round(bounds.viewportY + (bounds.height - level.worldHeight) / 2),
  };
}

function formatClock(seconds: number): string {
  const sign = seconds < 0 ? '-' : '';
  const abs = Math.abs(seconds);
  return `${sign}${abs.toFixed(2).padStart(5, '0')}`;
}

export function GameViewport({ mode }: GameViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tutorialLayerRef = useRef<HTMLDivElement | null>(null);
  const syncRef = useRef<SyncHandle | null>(null);
  const levelRef = useRef<LevelConfig>(getLevelById(readInitialLevelId()));
  const snapshotRef = useRef<WorldSnapshot | null>(
    isMockMode ? mockSnapshot({ levelId: levelRef.current.id }) : null
  );
  const lastHudSyncRef = useRef<number>(0);
  const [uiTheme] = useUiTheme();
  // Optional Fragments art; null paints Classic (default, while loading, and after OFF).
  const [skin, setSkin] = useState<RenderSkin | null>(null);
  const skinRef = useRef<RenderSkin | null>(null);

  const [missingModes, setMissingModes] = useState<TimelineMode[]>([]);
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [muted, setMutedState] = useState<boolean>(() => isMuted());
  const [hud, setHud] = useState<HudState>(() => ({
    levelId: levelRef.current.id,
    worldTime: 0,
    activeTutorialId:
      mode === 'present' ? (levelRef.current.tutorialSteps?.[0]?.id ?? null) : null,
    levelCleared: false,
    hasSnapshot: isMockMode,
  }));

  const syncHudFromSnapshot = useCallback((snap: WorldSnapshot | null, force = false) => {
    if (!snap) {
      setHud((prev) => (prev.hasSnapshot ? { ...prev, hasSnapshot: false } : prev));
      return;
    }
    const now = performance.now();
    const shouldThrottle = !force && now - lastHudSyncRef.current < 80;
    if (shouldThrottle) return;
    lastHudSyncRef.current = now;

    setHud((prev) => {
      if (
        prev.hasSnapshot &&
        prev.levelId === snap.levelId &&
        prev.activeTutorialId === snap.activeTutorialId &&
        prev.levelCleared === snap.levelCleared &&
        Math.abs(prev.worldTime - snap.worldTime) < 0.04
      ) {
        return prev;
      }
      return {
        levelId: snap.levelId,
        worldTime: snap.worldTime,
        activeTutorialId: snap.activeTutorialId,
        levelCleared: snap.levelCleared,
        hasSnapshot: true,
      };
    });
  }, []);

  const initPresentLevel = useCallback(
    (levelId: string) => {
      const nextLevel = getLevelById(levelId);
      levelRef.current = nextLevel;
      resizeWindowToLevel('present', nextLevel.id);
      const bounds = syncRef.current?.getMyBounds();
      const anchor = computeCenteredAnchor(nextLevel, bounds);
      const initial = createInitialSnapshot(nextLevel, anchor);
      snapshotRef.current = initial;
      syncHudFromSnapshot(initial, true);
    },
    [syncHudFromSnapshot]
  );

  const handleLoadLevel = useCallback(
    (levelId: string) => {
      if (mode === 'present') {
        initPresentLevel(levelId);
      }
    },
    [mode, initPresentLevel]
  );

  const handleResetLevel = useCallback(() => {
    if (mode === 'present') {
      initPresentLevel(levelRef.current.id);
    }
  }, [mode, initPresentLevel]);

  // Fragments art is imported only after opt-in; turning it OFF wins over a late import.
  useEffect(() => {
    if (uiTheme !== 'fragments') {
      skinRef.current = null;
      setSkin(null);
      return;
    }
    let cancelled = false;
    import('../engine/fragments')
      .then((m) => m.loadFragmentsSkin())
      .then((loaded) => {
        if (cancelled) return;
        skinRef.current = loaded;
        setSkin(loaded);
      })
      .catch((err) => {
        console.warn('[chronoframe] Fragments art unavailable; staying on Classic rendering.', err);
      });
    return () => {
      cancelled = true;
      skinRef.current = null;
      setSkin(null);
    };
  }, [uiTheme]);

  // ?mock standalone rendering preview
  useEffect(() => {
    if (!isMockMode) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const snap = snapshotRef.current;
    if (!ctx || !snap) return;
    const bounds = mockBounds(mode, {
      viewportX: 0,
      viewportY: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    });
    const centeredSnap: WorldSnapshot = {
      ...snap,
      worldAnchor: computeCenteredAnchor(levelRef.current, bounds),
    };
    renderFrame(ctx, mode, levelRef.current, centeredSnap, bounds, undefined, skin);
  }, [mode, skin]);

  // Light ambient BGM + Web Audio unlock on first gesture (PRESENT window only)
  useEffect(() => {
    if (isMockMode || mode !== 'present') return;
    const onGesture = () => unlockAudio();
    window.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onGesture, { capture: true, passive: true });
    startBgm();
    return () => {
      window.removeEventListener('pointerdown', onGesture, { capture: true });
      window.removeEventListener('keydown', onGesture, { capture: true });
      stopBgm();
      notifyPresentClosed();
    };
  }, [mode]);

  // Close PAST and FUTURE windows automatically when PRESENT is closed
  useEffect(() => {
    if (isMockMode || mode === 'present') return;
    const channel = new SyncChannel();
    const unsubscribe = channel.subscribe((msg) => {
      if (msg.type === 'WINDOW_CLOSED' && msg.mode === 'present') {
        window.close();
      }
    });
    return () => {
      unsubscribe();
      channel.close();
    };
  }, [mode]);

  // Live multi-window sync + 60 FPS viewport loop
  useEffect(() => {
    if (isMockMode) return;

    if (mode !== 'present') {
      snapshotRef.current = null;
    }

    const sync = startSync(mode, {
      isInputEnabled: (source) => isWindowEnabled(levelRef.current, source),
      onSnapshot(snapshot) {
        const previous = snapshotRef.current;
        if (snapshot.levelId !== levelRef.current.id) {
          levelRef.current = getLevelById(snapshot.levelId);
          resizeWindowToLevel(mode, levelRef.current.id);
        }
        snapshotRef.current = snapshot;
        syncHudFromSnapshot(snapshot,
          previous?.levelId !== snapshot.levelId ||
          previous?.activeTutorialId !== snapshot.activeTutorialId ||
          previous?.levelCleared !== snapshot.levelCleared);
      },
      onLoadLevel(levelId) {
        handleLoadLevel(levelId);
      },
      onResetLevel() {
        handleResetLevel();
      },
      onWindowsChange(windows) {
        const missing = (['past', 'present', 'future'] as const).filter((m) => !windows[m]);
        setMissingModes(missing);
      },
    });
    syncRef.current = sync;

    if (mode === 'present') {
      initPresentLevel(levelRef.current.id);
    }
    setMissingModes(sync.getMissingModes());

    const handleInitialResize = () => {
      if (mode !== 'present') return;
      const current = snapshotRef.current;
      if (!current || current.worldTime > 0.5 || current.eventLog.length > 0) return;
      const centered = computeCenteredAnchor(levelRef.current, sync.getMyBounds());
      snapshotRef.current = { ...current, worldAnchor: centered };
    };
    window.addEventListener('resize', handleInitialResize);

    const loop = startViewportLoop({
      mode,
      sync,
      getSnapshot: () => snapshotRef.current,
      step:
        mode === 'present'
          ? (
              input: InputState,
              windows: Partial<Record<TimelineMode, WindowBounds>>,
              dt: number
            ) => {
              const current = snapshotRef.current;
              if (!current) return;
              const next = stepPhysics(current, levelRef.current, input, windows, dt);
              snapshotRef.current = next;
              processGameAudio(current, next, levelRef.current);
              const importantChange =
                next.activeTutorialId !== current.activeTutorialId ||
                next.levelCleared !== current.levelCleared;
              syncHudFromSnapshot(next, importantChange);
            }
          : undefined,
      render(snapshot, myBounds) {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!ctx) return;
        const activeLevel =
          snapshot.levelId === levelRef.current.id
            ? levelRef.current
            : getLevelById(snapshot.levelId);
        const windows = sync.getWindows();
        const tutorialLayer = tutorialLayerRef.current;
        if (tutorialLayer) {
          const presentBounds = mode === 'present' ? myBounds : windows.present;
          tutorialLayer.style.visibility = presentBounds ? 'visible' : 'hidden';
          if (presentBounds) {
            // Draw the same guide at the same desktop position in either window.
            // PAST then covers it with matching text instead of an opaque canvas.
            tutorialLayer.style.transform = `translate3d(${presentBounds.viewportX - myBounds.viewportX}px, ${presentBounds.viewportY - myBounds.viewportY}px, 0)`;
            tutorialLayer.style.width = `${presentBounds.width}px`;
            tutorialLayer.style.height = `${presentBounds.height}px`;
          }
        }
        renderFrame(ctx, mode, activeLevel, snapshot, myBounds, windows, skinRef.current);
      },
      isPaused: () => Boolean(snapshotRef.current?.levelCleared),
    });

    return () => {
      window.removeEventListener('resize', handleInitialResize);
      loop.dispose();
      syncRef.current = null;
      sync.dispose();
    };
  }, [mode, handleLoadLevel, handleResetLevel, initPresentLevel, syncHudFromSnapshot]);

  const handleReopenMode = useCallback((targetMode: TimelineMode) => {
    const sync = syncRef.current;
    const activeModes = sync ? (Object.keys(sync.getWindows()) as TimelineMode[]) : [];
    const opened = launchWindow(targetMode, levelRef.current.id, { activeModes });
    if (!opened) {
      setReopenError(`Pop-up blocked when reopening ${targetMode.toUpperCase()}. Allow pop-ups and try again.`);
    } else {
      setReopenError(null);
    }
  }, []);

  const handleReplayClick = useCallback(() => {
    syncRef.current?.sendResetLevel();
  }, []);

  const currentLevel = getLevelById(hud.levelId);
  const currentIndex = LEVELS.findIndex((lvl) => lvl.id === currentLevel.id);
  const nextLevel = currentIndex >= 0 && currentIndex + 1 < LEVELS.length ? LEVELS[currentIndex + 1] : undefined;

  const handleNextLevelClick = useCallback(() => {
    if (!nextLevel) return;
    syncRef.current?.sendLoadLevel(nextLevel.id);
  }, [nextLevel]);

  const futureCursed = isWindowCursed(currentLevel, 'future');
  const meta = mode === 'future' && futureCursed ? CURSED_FUTURE_META : MODE_META[mode];
  const pastEnabled = isWindowEnabled(currentLevel, 'past');
  const futureEnabled = isWindowEnabled(currentLevel, 'future');
  const futureDotClass = futureCursed ? 'bg-cursed' : 'bg-future';
  const modeEnabled = isWindowEnabled(currentLevel, mode);
  const enabledModeNames = (['past', 'present', 'future'] as const)
    .filter((timeline) => isWindowEnabled(currentLevel, timeline))
    .map((timeline) => timeline.toUpperCase())
    .join(' & ');
  const tutorialSteps = currentLevel.tutorialSteps?.filter((step) => step.trigger !== 'LEVEL_COMPLETE') ?? [];
  const activeTutorialIndex = tutorialSteps.findIndex((step) => step.id === hud.activeTutorialId);
  const activeTutorial = tutorialSteps[activeTutorialIndex];
  const trainingPreviewFinished = hud.worldTime >= (currentLevel.movingPlatforms?.[0]?.pauseForBoardingAtSec ?? 0);
  const pastOffset = getTimelineOffset(currentLevel, 'past');
  const presentOffset = getTimelineOffset(currentLevel, 'present');
  const futureOffset = getTimelineOffset(currentLevel, 'future');
  const modeOffset = getTimelineOffset(currentLevel, mode);
  const localClock = hud.worldTime + modeOffset;
  const presentMissing = mode !== 'present' && missingModes.includes('present');
  const peerMissingModes =
    mode === 'present'
      ? missingModes.filter((m) => m !== 'present' && isWindowEnabled(currentLevel, m))
      : [];

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-base select-none">
      {/* Full-bleed desktop-aligned canvas (0px viewport offset) */}
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />

      {/* Top frosted title strip matching ui-design.mp4 */}
      {uiTheme === 'fragments' ? (
        <header
          className={`cf-frag-header pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between ${
            FRAGMENTS_HEADER_CLASS[mode === 'future' && futureCursed ? 'cursed' : mode]
          }`}
        >
          <div className="cf-frag-header__lead flex items-center">
            <span className="cf-frag-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="cf-frag-header__level">{currentLevel.name}</span>
          </div>

          <div className="cf-frag-header__title">
            {meta.title} <span className="cf-frag-header__offset">{formatOffsetBadge(modeOffset)}</span>
          </div>

          <div className="cf-frag-header__clock">{formatClock(localClock)}</div>
        </header>
      ) : (
        <header
          className={`cf-glass pointer-events-none absolute inset-x-0 top-0 z-10 flex h-8 items-center justify-between border-x-0 border-t-0 px-3 ${meta.borderClass}`}
        >
          <div className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted sm:inline">
              {currentLevel.name}
            </span>
          </div>

          <div className={`font-mono text-[11px] font-semibold tracking-[0.2em] ${meta.textClass}`}>
            {meta.title} &nbsp; {formatOffsetBadge(modeOffset)}
          </div>

          <div className="rounded-full border border-line bg-white/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-ink">
            {formatClock(localClock)}
          </div>
        </header>
      )}

      {/* Keep an unused lens available for a later level without accepting input. */}
      {mode !== 'present' && !modeEnabled && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-sm fragments:bg-base-alt/80">
          <div className="cf-glass-strong max-w-xs rounded-2xl p-4 text-center">
            <div className={`font-mono text-[10px] font-semibold uppercase tracking-[0.2em] ${meta.textClass}`}>
              {meta.title}.exe OFFLINE IN THIS LEVEL
            </div>
            <p className="mt-1.5 text-xs text-ink-muted">
              This level uses {enabledModeNames}. You can leave this window open for another level.
            </p>
          </div>
        </div>
      )}

      {/* Waiting / missing PRESENT overlay in PAST and FUTURE windows */}
      {mode !== 'present' && modeEnabled && (!hud.hasSnapshot || presentMissing) && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4">
          <div className="cf-glass-strong pointer-events-auto max-w-xs rounded-2xl p-4 text-center">
            <div className={`font-mono text-[10px] font-semibold uppercase tracking-[0.2em] ${meta.textClass}`}>
              {presentMissing ? 'PRESENT.exe OFFLINE' : 'SYNCING TIMELINE...'}
            </div>
            <p className="mt-1.5 text-xs text-ink-muted">
              {presentMissing
                ? 'PRESENT.exe was closed. Reopen it to restart and drive this timeline lens.'
                : 'Waiting for initial snapshot from PRESENT.exe...'}
            </p>
            {presentMissing && (
              <button
                type="button"
                onClick={() => handleReopenMode('present')}
                className="mt-3 rounded-full bg-present px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-white shadow-sm transition hover:opacity-90 fragments:text-base-alt"
              >
                Reopen PRESENT.exe
              </button>
            )}
            {reopenError && <p className="mt-2 text-[11px] text-danger">{reopenError}</p>}
          </div>
        </div>
      )}

      {(mode === 'present' || mode === 'past') && hud.hasSnapshot && !presentMissing && currentLevel.id === 'level-0' && trainingPreviewFinished && activeTutorial && !hud.levelCleared && (
        <div
          ref={tutorialLayerRef}
          className="pointer-events-none absolute left-0 top-0 z-30 h-full w-full overflow-hidden"
          style={{ visibility: mode === 'present' ? 'visible' : 'hidden' }}
        >
          <TutorialDialog
            key={activeTutorial.id}
            step={activeTutorial}
            stepNumber={activeTutorialIndex + 1}
            stepCount={tutorialSteps.length}
          />
        </div>
      )}

      {/* PRESENT HUD: signature floating timeline pill */}
      {mode === 'present' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center gap-2 px-3">
          {reopenError && (
            <div className="pointer-events-auto rounded-full border border-danger/40 bg-white/95 px-4 py-1 text-[11px] text-danger shadow-sm fragments:bg-surface-strong">
              {reopenError}
            </div>
          )}

          <div className="cf-glass-strong pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-full px-4 py-1.5">
            <button
              type="button"
              onClick={handleReplayClick}
              title="Reset Level (R)"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-line-strong bg-white text-xs font-bold text-ink transition hover:bg-slate-50 active:scale-95 fragments:bg-surface fragments:hover:bg-base-alt"
            >
              ↺
            </button>
            <button
              type="button"
              onClick={() => setMutedState(toggleMute())}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-white text-ink transition hover:bg-slate-50 active:scale-95 fragments:bg-surface fragments:hover:bg-base-alt"
            >
              {muted ? (
                <svg viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true">
                  <path d="M7.5 3.25a.75.75 0 0 0-1.28-.53L3.72 5.22H2a.75.75 0 0 0-.75.75v4.06c0 .414.336.75.75.75h1.72l2.5 2.5a.75.75 0 0 0 1.28-.53V3.25Zm3.78 2.47a.75.75 0 1 0-1.06 1.06L11.44 8l-1.22 1.22a.75.75 0 1 0 1.06 1.06L12.5 9.06l1.22 1.22a.75.75 0 1 0 1.06-1.06L13.56 8l1.22-1.22a.75.75 0 0 0-1.06-1.06L12.5 6.94l-1.22-1.22Z" />
                </svg>
              ) : (
                <svg viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5 text-present" aria-hidden="true">
                  <path d="M7.5 3.25a.75.75 0 0 0-1.28-.53L3.72 5.22H2a.75.75 0 0 0-.75.75v4.06c0 .414.336.75.75.75h1.72l2.5 2.5a.75.75 0 0 0 1.28-.53V3.25Zm3.53 1.72a.75.75 0 0 0-1.06 1.06 2.75 2.75 0 0 1 0 3.94.75.75 0 1 0 1.06 1.06 4.25 4.25 0 0 0 0-6.06Zm2.12-2.12a.75.75 0 0 0-1.06 1.06 5.75 5.75 0 0 1 0 8.18.75.75 0 1 0 1.06 1.06 7.25 7.25 0 0 0 0-10.3Z" />
                </svg>
              )}
            </button>

            <div className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  !pastEnabled || missingModes.includes('past') ? 'bg-slate-300' : 'bg-past'
                }`}
              />
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                PAST
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-ink">
                {pastEnabled ? formatClock(hud.worldTime + pastOffset) : 'OFF'}
              </span>
            </div>

            <div className="h-4 w-px bg-line" />

            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-present" />
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                NOW
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-ink">
                {formatClock(hud.worldTime + presentOffset)}
              </span>
            </div>

            <div className="h-4 w-px bg-line" />

            <div className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  !futureEnabled || missingModes.includes('future') ? 'bg-slate-300' : futureDotClass
                }`}
              />
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                FUTURE
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-ink">
                {futureEnabled ? formatClock(hud.worldTime + futureOffset) : 'OFF'}
              </span>
            </div>

            {peerMissingModes.length > 0 && (
              <>
                <div className="h-4 w-px bg-line" />
                <div className="flex items-center gap-1.5">
                  {peerMissingModes.map((missingMode) => (
                    <button
                      key={missingMode}
                      type="button"
                      onClick={() => handleReopenMode(missingMode)}
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white transition hover:opacity-90 ${
                        missingMode === 'past'
                          ? 'bg-past fragments:text-base-alt'
                          : futureCursed
                            ? futureDotClass
                            : `${futureDotClass} fragments:text-base-alt`
                      }`}
                    >
                      Reopen {missingMode}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {mode === 'present' && (
        <LevelCompleteModal
          open={hud.levelCleared}
          levelName={currentLevel.name}
          clearTimeSec={hud.worldTime}
          onReplay={handleReplayClick}
          onNextLevel={nextLevel ? handleNextLevelClick : undefined}
        />
      )}
    </div>
  );
}
