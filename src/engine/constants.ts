/**
 * [Person 2 — feat/engine]
 * Shared simulation constants, Echo hitbox dimensions, and timeline visual palettes.
 * Harmonized with the light frosted-glass architectural theme (ui-design.mp4).
 */

import { isWindowCursed, LevelConfig, TimelineMode } from '../shared/types';

export const ECHO_WIDTH = 26;
export const ECHO_HEIGHT = 40;

export const PHYSICS = {
  FIXED_DT: 1 / 60,
  MAX_FRAME_DT: 0.05,
  MOVE_SPEED: 145,
  GROUND_ACCEL: 1600,
  AIR_ACCEL: 1100,
  GRAVITY: 1350,
  MAX_FALL_SPEED: 720,
  JUMP_VELOCITY: -380,
  COYOTE_TIME: 0.1,
  JUMP_BUFFER: 0.1,
  RESPAWN_DELAY: 0.22,
  GATE_OPEN_COLLISION_RATIO: 0.85,
  BRIDGE_AUTO_REFORM_AFTER_PAST_SEC: 1.0,
  LASER_BEAM_HALF_WIDTH: 5,
  SPIKE_INSET_X: 4,
  SPIKE_INSET_TOP: 6,
  PORTAL_INSET: 4,
  /** Ladder climb speed (px/s) while Up/W/Space is held. */
  CLIMB_SPEED: 260,
} as const;

export interface TimelinePalette {
  label: string;
  bg: string;
  bgSecondary: string;
  gridMinor: string;
  gridMajor: string;
  accent: string;
  accentBright: string;
  accentMuted: string;
  platformFill: string;
  platformInner: string;
  platformStroke: string;
  bridgeFill: string;
  bridgeStroke: string;
  laserCore: string;
  laserGlow: string;
  borderGlow: string;
}

export const PALETTES: Record<TimelineMode, TimelinePalette> = {
  past: {
    label: 'PAST -2.0s',
    bg: '#f7ebd8',
    bgSecondary: '#efdec2',
    gridMinor: 'rgba(180, 83, 9, 0.07)',
    gridMajor: 'rgba(180, 83, 9, 0.15)',
    accent: '#d97706',
    accentBright: '#fef3c7',
    accentMuted: 'rgba(217, 119, 6, 0.28)',
    platformFill: '#e8d2b0',
    platformInner: 'rgba(180, 83, 9, 0.09)',
    platformStroke: '#d97706',
    bridgeFill: 'rgba(245, 158, 11, 0.36)',
    bridgeStroke: '#b45309',
    laserCore: '#fffbeb',
    laserGlow: 'rgba(217, 119, 6, 0.58)',
    borderGlow: '#f59e0b',
  },
  present: {
    label: 'PRESENT 0.0s',
    bg: '#e7efef',
    bgSecondary: '#dae5e5',
    gridMinor: 'rgba(15, 118, 110, 0.07)',
    gridMajor: 'rgba(15, 118, 110, 0.14)',
    accent: '#0d9488',
    accentBright: '#ccfbf1',
    accentMuted: 'rgba(13, 148, 136, 0.24)',
    platformFill: '#cbd9d8',
    platformInner: 'rgba(15, 23, 42, 0.06)',
    platformStroke: '#0f766e',
    bridgeFill: 'rgba(13, 148, 136, 0.26)',
    bridgeStroke: '#0f766e',
    laserCore: '#ffffff',
    laserGlow: 'rgba(225, 29, 72, 0.65)',
    borderGlow: '#14b8a6',
  },
  future: {
    label: 'FUTURE +4.0s',
    bg: '#ede8f7',
    bgSecondary: '#e1d8f2',
    gridMinor: 'rgba(109, 40, 217, 0.07)',
    gridMajor: 'rgba(109, 40, 217, 0.15)',
    accent: '#7c3aed',
    accentBright: '#ede9fe',
    accentMuted: 'rgba(124, 58, 237, 0.26)',
    platformFill: '#d8cef0',
    platformInner: 'rgba(109, 40, 217, 0.08)',
    platformStroke: '#6d28d9',
    bridgeFill: 'rgba(139, 92, 246, 0.28)',
    bridgeStroke: '#7c3aed',
    laserCore: '#faf5ff',
    laserGlow: 'rgba(147, 51, 234, 0.62)',
    borderGlow: '#8b5cf6',
  },
};

/** Pink palette for a cursed FUTURE lens (entering it kills Echo). */
export const CURSED_FUTURE_PALETTE: TimelinePalette = {
  label: 'FUTURE · CURSED',
  bg: '#fbe7f1',
  bgSecondary: '#f6d5e6',
  gridMinor: 'rgba(219, 39, 119, 0.07)',
  gridMajor: 'rgba(219, 39, 119, 0.16)',
  accent: '#db2777',
  accentBright: '#fce7f3',
  accentMuted: 'rgba(219, 39, 119, 0.26)',
  platformFill: '#f0c9dd',
  platformInner: 'rgba(190, 24, 93, 0.08)',
  platformStroke: '#be185d',
  bridgeFill: 'rgba(236, 72, 153, 0.28)',
  bridgeStroke: '#db2777',
  laserCore: '#fdf2f8',
  laserGlow: 'rgba(236, 72, 153, 0.62)',
  borderGlow: '#ec4899',
};

/** Palette for a timeline window, taking per-level overrides (cursed FUTURE) into account. */
export function getWindowPalette(level: LevelConfig | null | undefined, mode: TimelineMode): TimelinePalette {
  if (mode === 'future' && isWindowCursed(level, 'future')) return CURSED_FUTURE_PALETTE;
  return PALETTES[mode];
}

/** Opt-in "Fragments of Memory" palettes; PALETTES above stays the Classic default. */
export const FRAGMENTS_PALETTES: Record<TimelineMode, TimelinePalette> = {
  past: {
    label: PALETTES.past.label,
    bg: '#4d3d37',
    bgSecondary: '#705345',
    gridMinor: 'transparent',
    gridMajor: 'transparent',
    accent: '#f2ba83',
    accentBright: '#ffe3bf',
    accentMuted: 'rgba(242, 186, 131, 0.33)',
    platformFill: '#655143',
    platformInner: 'rgba(34, 27, 27, 0.2)',
    platformStroke: '#ffd5a3',
    bridgeFill: '#705442',
    bridgeStroke: '#ffdaac',
    laserCore: '#fff8ef',
    laserGlow: 'rgba(255, 61, 45, 0.72)',
    borderGlow: '#eeb57a',
  },
  present: {
    label: PALETTES.present.label,
    bg: '#323640',
    bgSecondary: '#59555a',
    gridMinor: 'transparent',
    gridMajor: 'transparent',
    accent: '#f3d7af',
    accentBright: '#fff0d5',
    accentMuted: 'rgba(243, 215, 175, 0.26)',
    platformFill: '#5a4f4b',
    platformInner: 'rgba(30, 28, 32, 0.2)',
    platformStroke: '#ffe5bc',
    bridgeFill: '#69574d',
    bridgeStroke: '#ffe7c9',
    laserCore: '#fff8ef',
    laserGlow: 'rgba(255, 61, 45, 0.72)',
    borderGlow: '#dbcdc0',
  },
  future: {
    label: PALETTES.future.label,
    bg: '#344354',
    bgSecondary: '#566d87',
    gridMinor: 'transparent',
    gridMajor: 'transparent',
    accent: '#b3d4f5',
    accentBright: '#ecf7ff',
    accentMuted: 'rgba(179, 212, 245, 0.35)',
    platformFill: '#4e5a6a',
    platformInner: 'rgba(25, 36, 49, 0.22)',
    platformStroke: '#dceeff',
    bridgeFill: '#526279',
    bridgeStroke: '#d7ebff',
    laserCore: '#fff8ef',
    laserGlow: 'rgba(255, 61, 45, 0.72)',
    borderGlow: '#a5c8f5',
  },
};

/**
 * Fragments palette for a timeline window. A cursed FUTURE lens keeps the Classic
 * CURSED_FUTURE_PALETTE so its pink warning chrome reads the same in both themes.
 */
export function getFragmentsWindowPalette(
  level: LevelConfig | null | undefined,
  mode: TimelineMode
): TimelinePalette {
  if (mode === 'future' && isWindowCursed(level, 'future')) return CURSED_FUTURE_PALETTE;
  return FRAGMENTS_PALETTES[mode];
}
