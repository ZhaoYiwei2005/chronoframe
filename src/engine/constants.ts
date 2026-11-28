/**
 * [Person 2 — feat/engine]
 * Shared simulation constants, Echo hitbox dimensions, and timeline visual palettes.
 */

import { TimelineMode } from '../shared/types';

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
    bg: '#161108',
    bgSecondary: '#1f170b',
    gridMinor: 'rgba(245, 158, 11, 0.08)',
    gridMajor: 'rgba(245, 158, 11, 0.18)',
    accent: '#f59e0b',
    accentBright: '#fde68a',
    accentMuted: 'rgba(245, 158, 11, 0.28)',
    platformFill: '#1e160c',
    platformInner: 'rgba(245, 158, 11, 0.09)',
    platformStroke: '#f59e0b',
    bridgeFill: 'rgba(245, 158, 11, 0.28)',
    bridgeStroke: '#fbbf24',
    laserCore: '#fef3c7',
    laserGlow: 'rgba(245, 158, 11, 0.65)',
    borderGlow: '#f59e0b',
  },
  present: {
    label: 'PRESENT 0.0s',
    bg: '#0b111a',
    bgSecondary: '#101824',
    gridMinor: 'rgba(56, 189, 248, 0.08)',
    gridMajor: 'rgba(56, 189, 248, 0.16)',
    accent: '#38bdf8',
    accentBright: '#e0f2fe',
    accentMuted: 'rgba(56, 189, 248, 0.28)',
    platformFill: '#111a26',
    platformInner: 'rgba(148, 163, 184, 0.08)',
    platformStroke: '#7dd3fc',
    bridgeFill: 'rgba(56, 189, 248, 0.24)',
    bridgeStroke: '#38bdf8',
    laserCore: '#f8fafc',
    laserGlow: 'rgba(244, 63, 94, 0.72)',
    borderGlow: '#38bdf8',
  },
  future: {
    label: 'FUTURE +2.0s',
    bg: '#120b1f',
    bgSecondary: '#1a102b',
    gridMinor: 'rgba(192, 132, 252, 0.09)',
    gridMajor: 'rgba(192, 132, 252, 0.19)',
    accent: '#c084fc',
    accentBright: '#f3e8ff',
    accentMuted: 'rgba(192, 132, 252, 0.28)',
    platformFill: '#191029',
    platformInner: 'rgba(192, 132, 252, 0.09)',
    platformStroke: '#c084fc',
    bridgeFill: 'rgba(192, 132, 252, 0.24)',
    bridgeStroke: '#d8b4fe',
    laserCore: '#faf5ff',
    laserGlow: 'rgba(217, 70, 239, 0.7)',
    borderGlow: '#c084fc',
  },
};
