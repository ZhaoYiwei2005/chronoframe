/**
 * [Person 2 — feat/engine]
 * 60 FPS HTML5 Canvas renderer for PAST (-2.0s), PRESENT (0.0s), and FUTURE (+4.0s).
 * Uses desktop-coordinate translation so all 3 windows stay pixel-aligned.
 */

import {
  getTimelineOffset,
  isWindowCursed,
  isWindowEnabled,
  LevelConfig,
  QuantumZoneConfig,
  Rect,
  TimelineMode,
} from '../shared/types';
import { EchoState, WindowBounds, WorldSnapshot } from '../shared/protocol';
import { getOverlapRect, resolveTimelineAt } from '../sync/overlap';
import { ladderTimeLeft, MechanismState, resolveMechanisms } from './mechanisms';
import { ECHO_HEIGHT, ECHO_WIDTH, getWindowPalette, TimelinePalette } from './constants';
import {
  EvaluatedBridge,
  EvaluatedGate,
  EvaluatedLaser,
  EvaluatedLaserSequence,
  EvaluatedLever,
  EvaluatedMovingPlatform,
  EvaluatedQuantumHazard,
  EvaluatedWorld,
  evaluateWorld,
  EvaluatedBox,
} from './timeline';

/** Non-palette paint colours. CLASSIC_INK holds the original literals. */
export interface RenderInk {
  badgeFill: string;
  badgeText: string;
  badgeTrack: string;
  ghostStroke: string;
  ghostText: string;
  portalGhostStroke: string;
  portalGhostText: string;
  portalLabel: string;
  portalCountdown: string;
  slotGuide: string;
  slotIdle: string;
  slotIdleLed: string;
  safe: string;
  safeText: string;
  safeLed: string;
  safeFill: string;
  safeStroke: string;
  zoneLabel: string;
  warningRgb: string;
  quantumRealRgb: string;
  quantumAltRgb: string;
  quantumGuideRgb: string;
  instruction: string;
  hintAccent: string;
  mechanismNeutral: string;
  mechanismGhost: string;
  switchIdleFill: string;
  checkpointIdle: string;
  checkpointIdleText: string;
  checkpointReachedText: string;
  lockedPortalStroke: string;
}

export const CLASSIC_INK: RenderInk = {
  badgeFill: 'rgba(255, 255, 255, 0.92)',
  badgeText: '#0f172a',
  badgeTrack: 'rgba(15, 23, 42, 0.12)',
  ghostStroke: 'rgba(71, 85, 105, 0.42)',
  ghostText: 'rgba(71, 85, 105, 0.72)',
  portalGhostStroke: 'rgba(100, 116, 139, 0.45)',
  portalGhostText: 'rgba(100, 116, 139, 0.8)',
  portalLabel: '#4c1d95',
  portalCountdown: '#7c3aed',
  slotGuide: 'rgba(71, 85, 105, 0.25)',
  slotIdle: '#64748b',
  slotIdleLed: '#94a3b8',
  safe: '#059669',
  safeText: '#047857',
  safeLed: '#10b981',
  safeFill: 'rgba(16, 185, 129, 0.14)',
  safeStroke: 'rgba(16, 185, 129, 0.65)',
  zoneLabel: '#334155',
  warningRgb: '217, 119, 6',
  quantumRealRgb: '225, 29, 72',
  quantumAltRgb: '59, 130, 246',
  quantumGuideRgb: '59, 130, 246',
  instruction: '#1e293b',
  hintAccent: '#0f172a',
  mechanismNeutral: '#475569',
  mechanismGhost: 'rgba(100, 116, 139, 0.35)',
  switchIdleFill: '#ffffff',
  checkpointIdle: '#94a3b8',
  checkpointIdleText: '#64748b',
  checkpointReachedText: '#15803d',
  lockedPortalStroke: 'rgba(100, 116, 139, 0.6)',
};

/**
 * Optional art layer (Fragments of Memory). Every hook paints in the same translated
 * world space with the same evaluated state; returning false/null keeps the Classic shape.
 * Hooks never change geometry, hitboxes or timing.
 */
export interface RenderSkin {
  /** Set when a hook throws; later frames render Classic until the skin is recreated. */
  failed: boolean;
  ink: RenderInk;
  palette(level: LevelConfig, mode: TimelineMode): TimelinePalette;
  /** Replaces the grid; `view` is the visible world rectangle of this window. */
  drawBackdrop(ctx: CanvasRenderingContext2D, level: LevelConfig, mode: TimelineMode, view: Rect): boolean;
  drawPlatforms(ctx: CanvasRenderingContext2D, platforms: Rect[], palette: TimelinePalette, mode: TimelineMode): boolean;
  drawSpikes(ctx: CanvasRenderingContext2D, spikes: Rect[], palette: TimelinePalette): boolean;
  drawDeck(ctx: CanvasRenderingContext2D, deck: Rect, palette: TimelinePalette, mode: TimelineMode, urgent: boolean): boolean;
  /**
   * Housing plus its lens (lit by laser.state). Returns the housing's top Y so badges clear it,
   * or null for the Classic housing and LED.
   */
  drawLaserEmitter(ctx: CanvasRenderingContext2D, laser: EvaluatedLaser, palette: TimelinePalette): number | null;
  drawLaserBeam(ctx: CanvasRenderingContext2D, laser: EvaluatedLaser, palette: TimelinePalette, worldTime: number): boolean;
  /** Gantry plus per-slot apertures (lit from slot state). Returns its top Y, or null for Classic. */
  drawSequenceGantry(ctx: CanvasRenderingContext2D, seq: EvaluatedLaserSequence, palette: TimelinePalette): number | null;
  /** Fill of one active or safe bay between its top and floor; labels stay with the renderer. */
  drawSequenceBay(
    ctx: CanvasRenderingContext2D,
    slot: EvaluatedLaserSequence['slots'][number],
    top: number,
    floorY: number,
    state: 'active' | 'safe',
    worldTime: number
  ): boolean;
  /** Launcher socket in the Classic 22×20 turret area. */
  drawQuantumTurret(ctx: CanvasRenderingContext2D, x: number, y: number): boolean;
  /** One evaluated quantum hazard (skimmer, falling strike or blast), including its trail. */
  drawQuantumHazard(ctx: CanvasRenderingContext2D, hazard: EvaluatedQuantumHazard): boolean;
  drawPortal(ctx: CanvasRenderingContext2D, portal: Rect, worldTime: number): boolean;
  drawEcho(ctx: CanvasRenderingContext2D, echo: EchoState, worldTime: number): boolean;
  /**
   * Level 5 mechanisms (optional). Same rule as above: paint only, at the given geometry;
   * omit or return false to keep the Classic shape. Labels, lock icons and badges stay Classic.
   */
  drawLadder?(ctx: CanvasRenderingContext2D, ladder: Rect, color: string, tinted: boolean): boolean;
  drawHatch?(ctx: CanvasRenderingContext2D, hatch: Rect, open: boolean, color: string, palette: TimelinePalette): boolean;
  drawPressurePlate?(ctx: CanvasRenderingContext2D, plate: Rect, pressed: boolean, color: string, onCeiling: boolean): boolean;
  drawBalloonBox?(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): boolean;
  drawSwitch?(
    ctx: CanvasRenderingContext2D,
    sw: Rect,
    kind: 'jump' | 'floor',
    hit: boolean,
    color: string,
    rodTop: number
  ): boolean;
  drawPlateLaser?(ctx: CanvasRenderingContext2D, laser: EvaluatedWorld['plateLasers'][number], color: string): boolean;
}

/** Runs one art hook behind a guard; any throw retires the skin and restores canvas state. */
function paintArt<T>(
  ctx: CanvasRenderingContext2D,
  art: RenderSkin | null,
  fallback: T,
  paint: (skin: RenderSkin) => T
): T {
  if (!art || art.failed) return fallback;
  ctx.save();
  try {
    return paint(art);
  } catch (err) {
    art.failed = true;
    console.warn('[chronoframe] Fragments art failed; falling back to Classic rendering.', err);
    return fallback;
  } finally {
    ctx.restore();
  }
}

function drawPillBadge(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  bottomY: number,
  text: string,
  accentColor: string,
  progress?: number,
  compact = false,
  ink: RenderInk = CLASSIC_INK
): void {
  ctx.save();
  ctx.font = compact
    ? 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace'
    : 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  const textW = ctx.measureText(text).width;
  const padX = compact ? 5 : 8;
  const boxW = Math.max(compact ? 48 : 64, textW + padX * 2);
  const boxH = progress !== undefined ? (compact ? 21 : 24) : 18;
  const x = centerX - boxW / 2;
  const y = bottomY - boxH;

  ctx.fillStyle = ink.badgeFill;
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = ink.badgeText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, centerX, y + (compact ? 8 : 9));

  if (progress !== undefined) {
    const barX = x + (compact ? 5 : 6);
    const barY = y + (compact ? 15 : 17);
    const barW = boxW - (compact ? 10 : 12);
    const clamped = Math.max(0, Math.min(1, progress));
    ctx.fillStyle = ink.badgeTrack;
    ctx.fillRect(barX, barY, barW, 3);
    ctx.fillStyle = accentColor;
    ctx.fillRect(barX, barY, barW * clamped, 3);
  }
  ctx.restore();
}

function drawCyberGrid(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  palette: TimelinePalette,
  offsetX: number,
  offsetY: number,
  viewW: number,
  viewH: number
): void {
  const minor = 32;
  const major = 128;

  const worldLeft = -offsetX;
  const worldTop = -offsetY;
  const worldRight = worldLeft + viewW;
  const worldBottom = worldTop + viewH;

  const startX = Math.floor(worldLeft / minor) * minor;
  const startY = Math.floor(worldTop / minor) * minor;

  ctx.save();
  ctx.lineWidth = 1;

  for (let x = startX; x <= worldRight; x += minor) {
    ctx.strokeStyle = x % major === 0 ? palette.gridMajor : palette.gridMinor;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, worldTop);
    ctx.lineTo(x + 0.5, worldBottom);
    ctx.stroke();
  }

  for (let y = startY; y <= worldBottom; y += minor) {
    ctx.strokeStyle = y % major === 0 ? palette.gridMajor : palette.gridMinor;
    ctx.beginPath();
    ctx.moveTo(worldLeft, y + 0.5);
    ctx.lineTo(worldRight, y + 0.5);
    ctx.stroke();
  }

  // Subtle level arena frame
  ctx.strokeStyle = palette.accentMuted;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0, 0, level.worldWidth, level.worldHeight);
  ctx.restore();
}

function drawPlatforms(
  ctx: CanvasRenderingContext2D,
  platforms: Array<Rect & { id: string }>,
  palette: TimelinePalette
): void {
  ctx.save();
  for (const p of platforms) {
    ctx.fillStyle = palette.platformFill;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    // Subtle interior panel lines
    ctx.strokeStyle = palette.platformInner;
    ctx.lineWidth = 1;
    for (let gx = p.x + 32; gx < p.x + p.w; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, p.y + 4);
      ctx.lineTo(gx + 0.5, p.y + p.h);
      ctx.stroke();
    }

    ctx.strokeStyle = palette.accentMuted;
    ctx.strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1);

    // Neon top surface trim
    ctx.shadowColor = palette.accent;
    ctx.shadowBlur = 8;
    ctx.fillStyle = palette.platformStroke;
    ctx.fillRect(p.x, p.y, p.w, 3);
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function drawSpikes(
  ctx: CanvasRenderingContext2D,
  spikes: Array<Rect & { id: string }>,
  palette: TimelinePalette
): void {
  ctx.save();
  const toothW = 12;

  for (const spike of spikes) {
    const baseH = 5;
    const tipY = spike.y;
    const baseY = spike.y + spike.h - baseH;

    ctx.fillStyle = '#1f2937';
    ctx.fillRect(spike.x, baseY, spike.w, baseH);
    ctx.fillStyle = palette.accentMuted;
    ctx.fillRect(spike.x, baseY, spike.w, 1.5);

    const count = Math.max(1, Math.floor(spike.w / toothW));
    const actualToothW = spike.w / count;

    for (let i = 0; i < count; i++) {
      const tx = spike.x + i * actualToothW;
      const midX = tx + actualToothW / 2;

      // Left highlight facet
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(tx, baseY);
      ctx.lineTo(midX, tipY);
      ctx.lineTo(midX, baseY);
      ctx.closePath();
      ctx.fill();

      // Right shaded facet
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.moveTo(midX, tipY);
      ctx.lineTo(tx + actualToothW, baseY);
      ctx.lineTo(midX, baseY);
      ctx.closePath();
      ctx.fill();

      // Danger tip glint
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(midX - 1, tipY, 2, 3);
    }
  }
  ctx.restore();
}

function drawMovingPlatforms(
  ctx: CanvasRenderingContext2D,
  movingPlatforms: EvaluatedMovingPlatform[],
  worldTime: number,
  palette: TimelinePalette,
  mode: TimelineMode = 'present',
  art: RenderSkin | null = null,
  ink: RenderInk = CLASSIC_INK
): void {
  ctx.save();
  for (const mp of movingPlatforms) {
    // Subtle track rail between start dock and destination
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = palette.accentMuted;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mp.x1 + mp.w / 2, mp.y1 + mp.h / 2);
    ctx.lineTo(mp.x2 + mp.w / 2, mp.y2 + mp.h / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Platform shuttle deck (evaluated position this frame)
    if (!paintArt(ctx, art, false, (skin) => skin.drawDeck(ctx, mp, palette, mode, false))) {
      ctx.shadowColor = palette.accent;
      ctx.shadowBlur = 10;
      ctx.fillStyle = palette.bridgeFill;
      ctx.beginPath();
      ctx.roundRect(mp.x, mp.y, mp.w, mp.h, 4);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = palette.platformStroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(mp.x + 0.5, mp.y + 0.5, mp.w - 1, mp.h - 1, 4);
      ctx.stroke();

      // Neon top trim
      ctx.fillStyle = palette.platformStroke;
      ctx.fillRect(mp.x + 2, mp.y, mp.w - 4, 3);
    }

    // Directional chevrons (>>> or <<<)
    const dir = mp.x2 >= mp.x1 ? 1 : -1;
    const midY = mp.y + mp.h / 2 + 1;
    const pulseShift = mp.state === 'moving' ? ((worldTime * 24) % 12) * dir : 0;
    ctx.strokeStyle = palette.accentBright;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let k = -1; k <= 1; k++) {
      const cx = mp.x + mp.w / 2 + k * 18 + pulseShift * 0.25;
      if (cx < mp.x + 10 || cx > mp.x + mp.w - 10) continue;
      ctx.beginPath();
      ctx.moveTo(cx - 3 * dir, midY - 3);
      ctx.lineTo(cx + 2 * dir, midY);
      ctx.lineTo(cx - 3 * dir, midY + 3);
      ctx.stroke();
    }

    if (mp.state === 'docked' && mp.timeUntilDepart !== null && mp.timeUntilDepart > 0) {
      drawPillBadge(
        ctx,
        mp.x + mp.w / 2,
        mp.y - 8,
        `DEPARTS IN ${mp.timeUntilDepart.toFixed(1)}s`,
        palette.accent,
        undefined,
        false,
        ink
      );
    }
  }
  ctx.restore();
}

function drawBridges(
  ctx: CanvasRenderingContext2D,
  bridges: EvaluatedBridge[],
  worldTime: number,
  pastOffsetAbsSec: number,
  palette: TimelinePalette,
  mode: TimelineMode = 'present',
  art: RenderSkin | null = null,
  ink: RenderInk = CLASSIC_INK
): void {
  ctx.save();
  for (const b of bridges) {
    if (b.solid) {
      const urgent = b.crumbleRemaining !== null && b.crumbleRemaining < 0.6;
      const jitterX = urgent ? Math.sin(worldTime * 55) * 1.5 : 0;
      const jitterY = urgent ? Math.cos(worldTime * 42) * 1.0 : 0;
      const bx = b.x + jitterX;
      const by = b.y + jitterY;

      // Under-bridge support brackets
      ctx.fillStyle = palette.accentMuted;
      ctx.beginPath();
      ctx.moveTo(bx, by + b.h);
      ctx.lineTo(bx + 18, by + b.h);
      ctx.lineTo(bx, by + b.h + 12);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(bx + b.w, by + b.h);
      ctx.lineTo(bx + b.w - 18, by + b.h);
      ctx.lineTo(bx + b.w, by + b.h + 12);
      ctx.closePath();
      ctx.fill();

      // Main bridge deck (art keeps the load-bearing top fixed at b.y; jitter stays Classic-only)
      if (!paintArt(ctx, art, false, (skin) => skin.drawDeck(ctx, b, palette, mode, urgent))) {
        ctx.shadowColor = urgent ? '#ef4444' : palette.bridgeStroke;
        ctx.shadowBlur = 10;
        ctx.fillStyle = urgent ? 'rgba(239, 68, 68, 0.32)' : palette.bridgeFill;
        ctx.fillRect(bx, by, b.w, b.h);
        ctx.shadowBlur = 0;

        ctx.strokeStyle = urgent ? '#f87171' : palette.bridgeStroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(bx + 1, by + 1, b.w - 2, b.h - 2);

        // Deck segments
        ctx.strokeStyle = palette.accentBright;
        ctx.lineWidth = 1;
        for (let sx = bx + 20; sx < bx + b.w - 4; sx += 20) {
          ctx.beginPath();
          ctx.moveTo(sx, by + 3);
          ctx.lineTo(sx, by + b.h - 3);
          ctx.stroke();
        }
      }

      if (b.crumbleRemaining !== null && b.crumbleRemaining > 0) {
        const maxWindow = b.crumbleDelay + pastOffsetAbsSec;
        const ratio = b.crumbleRemaining / maxWindow;
        const badgeColor = urgent ? '#f87171' : '#fbbf24';
        drawPillBadge(
          ctx,
          bx + b.w / 2,
          by - 8,
          `CRUMBLE IN ${b.crumbleRemaining.toFixed(1)}s`,
          badgeColor,
          ratio,
          false,
          ink
        );
      }
    } else {
      // Crumbled ghost silhouette
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = ink.ghostStroke;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
      ctx.setLineDash([]);

      ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = ink.ghostText;
      ctx.textAlign = 'center';
      ctx.fillText('CRUMBLED', b.x + b.w / 2, b.y - 6);
    }
  }
  ctx.restore();
}

function drawLevers(
  ctx: CanvasRenderingContext2D,
  levers: EvaluatedLever[]
): void {
  ctx.save();
  for (const lever of levers) {
    const baseY = lever.y + 8;
    const angle = lever.pulled ? 0.55 : -0.55;
    const handleLen = 22;
    const tipX = lever.x + Math.sin(angle) * handleLen;
    const tipY = baseY - 6 - Math.cos(angle) * handleLen;
    const color = lever.pulled ? '#059669' : '#e11d48';

    // Lever arm
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lever.x, baseY - 6);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    // Glowing handle orb
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Pedestal base
    ctx.fillStyle = '#334155';
    ctx.fillRect(lever.x - 10, baseY - 6, 20, 6);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(lever.x - 10, baseY - 6, 20, 6);

    ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = lever.pulled ? '#047857' : '#be123c';
    ctx.textAlign = 'center';
    ctx.fillText(lever.pulled ? 'ACTIVE' : 'LEVER', lever.x, baseY - 34);
  }
  ctx.restore();
}

function drawGates(
  ctx: CanvasRenderingContext2D,
  gates: EvaluatedGate[],
  mode: TimelineMode,
  modeOffsetSec: number,
  palette: TimelinePalette,
  ink: RenderInk = CLASSIC_INK
): void {
  ctx.save();
  for (const gate of gates) {
    // Outer architectural gate frame
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(gate.x, gate.y, gate.w, gate.h);
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(gate.x, gate.y, gate.w, gate.h);

    // Top shutter housing
    ctx.fillStyle = '#334155';
    ctx.fillRect(gate.x - 3, gate.y - 6, gate.w + 6, 8);

    // Retractable shutter door
    const closedH = Math.max(0, gate.h * (1 - gate.openRatio));
    if (closedH > 1) {
      ctx.fillStyle = gate.state === 'charging' ? 'rgba(13, 148, 136, 0.32)' : 'rgba(71, 85, 105, 0.85)';
      ctx.fillRect(gate.x + 2, gate.y + 2, gate.w - 4, closedH - 2);

      // Horizontal shutter ribs
      ctx.strokeStyle = gate.state === 'charging' ? palette.accent : '#94a3b8';
      ctx.lineWidth = 1;
      for (let sy = gate.y + 10; sy < gate.y + closedH - 2; sy += 10) {
        ctx.beginPath();
        ctx.moveTo(gate.x + 3, sy);
        ctx.lineTo(gate.x + gate.w - 3, sy);
        ctx.stroke();
      }

      // Bottom edge glow
      ctx.fillStyle = gate.solid ? '#e11d48' : '#059669';
      ctx.fillRect(gate.x + 2, gate.y + closedH - 2, gate.w - 4, 2);
    }

    // Status badge above gate
    const badgeCenterX = gate.x + gate.w / 2;
    const badgeBottomY = gate.y - 10;
    if (gate.state === 'closed') {
      drawPillBadge(ctx, badgeCenterX, badgeBottomY, 'LOCKED', '#e11d48', undefined, false, ink);
    } else if (gate.state === 'charging') {
      const pct = Math.round(gate.openRatio * 100);
      drawPillBadge(ctx, badgeCenterX, badgeBottomY, `CHARGING ${pct}%`, '#0d9488', gate.openRatio, false, ink);
    } else {
      const sign = modeOffsetSec >= 0 ? '+' : '';
      const label = mode === 'future' ? `OPEN (${sign}${modeOffsetSec.toFixed(1)}s)` : 'OPEN';
      drawPillBadge(ctx, badgeCenterX, badgeBottomY, label, mode === 'future' ? palette.accent : '#059669', undefined, false, ink);
    }
  }
  ctx.restore();
}

function drawLasers(
  ctx: CanvasRenderingContext2D,
  lasers: EvaluatedLaser[],
  worldTime: number,
  palette: TimelinePalette,
  art: RenderSkin | null = null,
  ink: RenderInk = CLASSIC_INK
): void {
  ctx.save();
  for (const laser of lasers) {
    const bottomY = laser.y + laser.height;

    // Ceiling emitter housing
    const artHousingTop = paintArt(ctx, art, null, (skin) => skin.drawLaserEmitter(ctx, laser, palette));
    if (artHousingTop === null) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(laser.x - 12, laser.y - 8, 24, 10);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(laser.x - 12, laser.y - 8, 24, 10);
    }
    const badgeBottomY = artHousingTop === null ? laser.y - 12 : artHousingTop - 4;

    // Emitter lens LED (the art housing paints its own lens)
    if (artHousingTop === null) {
      const ledColor =
        laser.state === 'firing' ? '#f43f5e' : laser.state === 'warning' ? '#fbbf24' : '#475569';
      ctx.fillStyle = ledColor;
      ctx.beginPath();
      ctx.arc(laser.x, laser.y + 3, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Always render countdown timer above emitter matching current laser state (ON/OFF remaining)
    if (laser.state === 'firing') {
      const onRemaining = Math.max(0, laser.fireDuration * (1 - laser.fireProgress));
      drawPillBadge(
        ctx,
        laser.x,
        badgeBottomY,
        `ON ${onRemaining.toFixed(1)}s`,
        '#e11d48',
        Math.max(0, Math.min(1, 1 - laser.fireProgress)),
        true,
        ink
      );
    } else {
      const offDuration = Math.max(0.01, laser.period - laser.fireDuration);
      const ratio = Math.max(0, Math.min(1, laser.timeUntilFire / offDuration));
      const badgeColor = laser.state === 'warning' ? '#d97706' : '#64748b';
      drawPillBadge(
        ctx,
        laser.x,
        badgeBottomY,
        `OFF ${laser.timeUntilFire.toFixed(1)}s`,
        badgeColor,
        ratio,
        true,
        ink
      );
    }

    if (laser.state === 'warning') {
      const pulse = 0.5 + 0.5 * Math.abs(Math.sin(worldTime * (6 + 10 * laser.warningIntensity)));
      ctx.strokeStyle = `rgba(${ink.warningRgb}, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -worldTime * 48;
      ctx.beginPath();
      ctx.moveTo(laser.x, laser.y + 5);
      ctx.lineTo(laser.x, bottomY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Floor warning reticle
      ctx.strokeStyle = `rgba(225, 29, 72, ${pulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(laser.x - 10, bottomY - 1);
      ctx.lineTo(laser.x + 10, bottomY - 1);
      ctx.stroke();
    } else if (laser.state === 'firing') {
      if (paintArt(ctx, art, false, (skin) => skin.drawLaserBeam(ctx, laser, palette, worldTime))) continue;
      // Outer neon glow beam
      ctx.shadowColor = palette.laserGlow;
      ctx.shadowBlur = 18;
      ctx.fillStyle = palette.laserGlow;
      ctx.fillRect(laser.x - 6, laser.y + 4, 12, laser.height - 4);

      // White-hot inner core
      ctx.shadowBlur = 0;
      ctx.fillStyle = palette.laserCore;
      ctx.fillRect(laser.x - 2, laser.y + 4, 4, laser.height - 4);

      // Floor spark flare
      const flareR = 6 + Math.sin(worldTime * 40) * 2;
      ctx.fillStyle = palette.laserCore;
      ctx.beginPath();
      ctx.arc(laser.x, bottomY - 2, flareR, Math.PI, 0);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawPortalCountdown(
  ctx: CanvasRenderingContext2D,
  worldWidth: number,
  worldTime: number,
  portalExpireSec: number,
  ink: RenderInk = CLASSIC_INK
): void {
  const remaining = Math.max(0, portalExpireSec - worldTime);
  const label =
    remaining > 0
      ? `SYNC CORE CLOSED IN ${remaining.toFixed(1)}s`
      : 'SYNC CORE CLOSED';
  ctx.save();
  ctx.font = 'bold 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = remaining < 1.5 ? '#e11d48' : ink.portalCountdown;
  ctx.fillText(label, worldWidth / 2, 122);
  ctx.restore();
}

function drawPortal(
  ctx: CanvasRenderingContext2D,
  portal: Rect,
  worldTime: number,
  portalExpireSec?: number,
  worldWidth = 720,
  mode: TimelineMode = 'present',
  art: RenderSkin | null = null,
  ink: RenderInk = CLASSIC_INK
): void {
  ctx.save();
  const cx = portal.x + portal.w / 2;
  const cy = portal.y + portal.h / 2;

  if (portalExpireSec !== undefined && worldTime >= portalExpireSec) {
    // Disappeared SYNC CORE silhouette
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = ink.portalGhostStroke;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, portal.w / 2, portal.h / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = ink.portalGhostText;
    ctx.textAlign = 'center';
    ctx.fillText('CORE GONE', cx, portal.y - 10);
    if (mode === 'present') {
      drawPortalCountdown(ctx, worldWidth, worldTime, portalExpireSec, ink);
    }
    ctx.restore();
    return;
  }

  if (!paintArt(ctx, art, false, (skin) => skin.drawPortal(ctx, portal, worldTime))) {
    const pulse = 1 + Math.sin(worldTime * 4) * 0.05;

    // Outer portal ring
    ctx.shadowColor = '#7c3aed';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = '#7c3aed';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy, (portal.w / 2) * pulse, (portal.h / 2) * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bright glow fill
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, portal.h / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    grad.addColorStop(0.5, 'rgba(167, 139, 250, 0.55)');
    grad.addColorStop(1, 'rgba(124, 58, 237, 0.12)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, (portal.w / 2 - 3) * pulse, (portal.h / 2 - 3) * pulse, 0, 0, Math.PI * 2);
    ctx.fill();

    // Floating diamond core
    const bobY = cy + Math.sin(worldTime * 3.2) * 4;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#6d28d9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, bobY - 12);
    ctx.lineTo(cx + 9, bobY);
    ctx.lineTo(cx, bobY + 12);
    ctx.lineTo(cx - 9, bobY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = ink.portalLabel;
  ctx.textAlign = 'center';
  ctx.fillText('SYNC CORE', cx, portal.y - 10);

  if (portalExpireSec !== undefined && mode === 'present') {
    drawPortalCountdown(ctx, worldWidth, worldTime, portalExpireSec, ink);
  }
  ctx.restore();
}

function drawEcho(
  ctx: CanvasRenderingContext2D,
  echo: EchoState,
  worldTime: number,
  art: RenderSkin | null = null
): void {
  ctx.save();
  const cx = echo.x + ECHO_WIDTH / 2;

  if (echo.dead) {
    // Glitch shatter particles on death
    ctx.fillStyle = '#67e8f9';
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + worldTime * 10;
      const dist = 6 + ((worldTime * 90) % 18);
      const px = cx + Math.cos(angle) * dist - 2;
      const py = echo.y + ECHO_HEIGHT / 2 + Math.sin(angle) * dist - 2;
      ctx.fillRect(px, py, 4, 4);
    }
    ctx.restore();
    return;
  }

  if (paintArt(ctx, art, false, (skin) => skin.drawEcho(ctx, echo, worldTime))) {
    ctx.restore();
    return;
  }

  const isMoving = Math.abs(echo.vx) > 10 && echo.grounded;
  const walkPhase = isMoving ? Math.sin(worldTime * 16) : 0;
  const bobY = isMoving ? Math.abs(Math.cos(worldTime * 16)) * -2 : 0;

  // Ground shadow
  if (echo.grounded) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.ellipse(cx, echo.y + ECHO_HEIGHT, 10, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
  ctx.shadowBlur = 8;

  // Legs
  const legTopY = echo.y + 29 + bobY;
  const leftLegOffset = echo.grounded ? walkPhase * 4 : -2;
  const rightLegOffset = echo.grounded ? -walkPhase * 4 : 2;
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(cx - 4, legTopY);
  ctx.lineTo(cx - 4 + leftLegOffset, echo.y + ECHO_HEIGHT - 1);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx + 4, legTopY);
  ctx.lineTo(cx + 4 + rightLegOffset, echo.y + ECHO_HEIGHT - 1);
  ctx.stroke();

  // Torso (warm architectural white + coral-amber scarf accent inspired by ui-design.mp4)
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cx - 6, echo.y + 18 + bobY, 12, 12, 3);
  ctx.fill();
  ctx.stroke();

  // Scarf / collar accent
  ctx.fillStyle = '#f97316';
  ctx.fillRect(cx - 7, echo.y + 17 + bobY, 14, 4);

  // Head
  const headX = echo.x + 2;
  const headY = echo.y + bobY;
  const headW = ECHO_WIDTH - 4;
  const headH = 17;
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(headX, headY, headW, headH, 4);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Directional dark-teal visor & eyes
  const eyeOffsetX = echo.facing * 2.5;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(headX + 3 + echo.facing * 1.5, headY + 4, headW - 6, 8, 2);
  ctx.fill();
  ctx.fillStyle = '#67e8f9';
  ctx.fillRect(cx - 4 + eyeOffsetX, headY + 6, 2.5, 4);
  ctx.fillRect(cx + 1.5 + eyeOffsetX, headY + 6, 2.5, 4);

  ctx.restore();
}

function drawLaserSequences(
  ctx: CanvasRenderingContext2D,
  sequences: EvaluatedLaserSequence[],
  worldTime: number,
  mode: TimelineMode,
  palette: TimelinePalette,
  ink: RenderInk = CLASSIC_INK,
  art: RenderSkin | null = null
): void {
  if (sequences.length === 0) return;
  ctx.save();
  for (const seq of sequences) {
    if (seq.slots.length === 0) continue;
    const first = seq.slots[0];
    const last = seq.slots[seq.slots.length - 1];
    const totalX = first.x;
    const totalW = last.x + last.w - first.x;
    const gantryY = first.y - 14;
    const floorY = first.y + first.h;

    // Overhead emitter gantry
    const artGantryTop = paintArt(ctx, art, null, (skin) => skin.drawSequenceGantry(ctx, seq, palette));
    if (artGantryTop === null) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(totalX - 4, gantryY, totalW + 8, 14);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(totalX - 4, gantryY, totalW + 8, 14);
    }

    for (const slot of seq.slots) {
      const isEntrySlot = slot.slotIndex === 0;
      const isExitSlot = slot.slotIndex === seq.slots.length - 1;
      const midX = slot.x + slot.w / 2;

      // Subtle slot divider guides
      ctx.strokeStyle = ink.slotGuide;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(slot.x, first.y);
      ctx.lineTo(slot.x, floorY);
      ctx.stroke();
      ctx.setLineDash([]);

      if (slot.slotIndex === seq.slots.length - 1) {
        ctx.strokeStyle = ink.slotGuide;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(slot.x + slot.w, first.y);
        ctx.lineTo(slot.x + slot.w, floorY);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Slot floor pad & number
      ctx.fillStyle = slot.safeIndicator
        ? ink.safe
        : slot.active
          ? '#e11d48'
          : ink.slotIdle;
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        isEntrySlot ? 'ENTRANCE 1' : isExitSlot ? 'EXIT 5' : `${slot.slotIndex + 1}`,
        midX,
        floorY + 14
      );

      // Emitter LED on gantry (the art gantry paints its own apertures)
      if (artGantryTop === null) {
        ctx.fillStyle = slot.active ? '#f43f5e' : slot.safeIndicator ? ink.safeLed : ink.slotIdleLed;
        ctx.beginPath();
        ctx.arc(midX, gantryY + 7, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (slot.active) {
        if (!paintArt(ctx, art, false, (skin) => skin.drawSequenceBay(ctx, slot, first.y, floorY, 'active', worldTime))) {
          // Active lethal laser field across slot
          ctx.fillStyle = 'rgba(225, 29, 72, 0.16)';
          ctx.fillRect(slot.x + 4, first.y, slot.w - 8, slot.h);

          ctx.shadowColor = palette.laserGlow;
          ctx.shadowBlur = 12;
          const beamOffsets = [-0.28, 0, 0.28];
          for (const rel of beamOffsets) {
            const bx = midX + slot.w * rel;
            ctx.fillStyle = palette.laserGlow;
            ctx.fillRect(bx - 4, first.y, 8, slot.h);
            ctx.fillStyle = palette.laserCore;
            ctx.fillRect(bx - 1.5, first.y, 3, slot.h);
          }
          ctx.shadowBlur = 0;

          // Floor impact strip
          const pulse = 0.65 + 0.35 * Math.sin(worldTime * 18 + slot.slotIndex);
          ctx.fillStyle = `rgba(225, 29, 72, ${pulse.toFixed(2)})`;
          ctx.fillRect(slot.x + 4, floorY - 4, slot.w - 8, 4);
        }
      } else if (slot.safeIndicator) {
        // Safe bay visual cue
        if (!paintArt(ctx, art, false, (skin) => skin.drawSequenceBay(ctx, slot, first.y, floorY, 'safe', worldTime))) {
          ctx.fillStyle = ink.safeFill;
          ctx.fillRect(slot.x + 3, first.y, slot.w - 6, slot.h);
          ctx.strokeStyle = ink.safeStroke;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(slot.x + 3, first.y + 1, slot.w - 6, slot.h - 2);

          ctx.fillStyle = ink.safe;
          ctx.fillRect(slot.x + 4, floorY - 4, slot.w - 8, 4);
        }

        ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = ink.safeText;
        ctx.textAlign = 'center';
        ctx.fillText('SAFE', midX, first.y + 14);
      }
    }

    // Status pill centered above the laser bank
    const bankCenterX = totalX + totalW / 2;
    const badgeBottomY = (artGantryTop ?? gantryY) - 6;
    if (seq.phase === 'initial-lock') {
      const prefix = mode === 'future' ? 'FUTURE LOCK' : 'ALL ON';
      drawPillBadge(
        ctx,
        bankCenterX,
        badgeBottomY,
        `${prefix} · ${seq.phaseRemainingSec.toFixed(1)}s`,
        '#e11d48',
        undefined,
        false,
        ink
      );
    } else if (seq.phase === 'move') {
      const label =
        seq.round >= seq.totalRounds
          ? `EXIT UNLOCKED! GO · ${seq.phaseRemainingSec.toFixed(1)}s`
          : `R${seq.round}/${seq.totalRounds} MOVE · ${seq.phaseRemainingSec.toFixed(1)}s`;
      drawPillBadge(
        ctx,
        bankCenterX,
        badgeBottomY,
        label,
        seq.round >= seq.totalRounds ? '#059669' : '#d97706',
        undefined,
        false,
        ink
      );
    } else if (seq.phase === 'hold') {
      const safeNum = (seq.safeSlotIndex ?? 0) + 1;
      const label =
        mode === 'future'
          ? `R${seq.round} SAFE: SLOT #${safeNum}`
          : `R${seq.round}/${seq.totalRounds} HOLD · ${seq.phaseRemainingSec.toFixed(1)}s`;
      drawPillBadge(
        ctx,
        bankCenterX,
        badgeBottomY,
        label,
        mode === 'future' ? '#7c3aed' : '#059669',
        undefined,
        false,
        ink
      );
    } else if (seq.phase === 'idle') {
      drawPillBadge(ctx, bankCenterX, badgeBottomY, 'ALL ON · WAITING', '#e11d48', undefined, false, ink);
    } else if (seq.phase === 'off') {
      drawPillBadge(ctx, bankCenterX, badgeBottomY, 'LASERS OFF', ink.slotIdle, undefined, false, ink);
    } else {
      drawPillBadge(
        ctx,
        bankCenterX,
        badgeBottomY,
        'FINAL ROUND · EXIT 5 OPEN',
        '#059669',
        undefined,
        false,
        ink
      );
    }
  }
  ctx.restore();
}

function drawQuantumZones(
  ctx: CanvasRenderingContext2D,
  zones: QuantumZoneConfig[] | undefined,
  palette: TimelinePalette,
  ink: RenderInk = CLASSIC_INK,
  art: RenderSkin | null = null
): void {
  if (!zones || zones.length === 0) return;
  ctx.save();
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    const centerX = zone.x + zone.w / 2;

    ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = palette.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`ZONE ${i + 1}`, centerX, Math.max(56, zone.y - 16));

    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = palette.accentMuted;
    ctx.lineWidth = 1;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
    ctx.setLineDash([]);

    if (zone.kind === 'skimmer') {
      const launchX = zone.launchX ?? zone.x + zone.w - 10;
      const endX = zone.endX ?? zone.x;
      const mh = zone.missileHeight ?? 12;
      const lowY = (zone.lowY ?? 302) + mh / 2;
      const highY = (zone.highY ?? 244) + mh / 2;

      ctx.strokeStyle = `rgba(${ink.quantumGuideRgb}, 0.18)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      for (const ly of [lowY, highY]) {
        ctx.beginPath();
        ctx.moveTo(endX, ly);
        ctx.lineTo(launchX + 12, ly);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      const turretX = launchX + 12;
      const turretY = (lowY + highY) / 2 - 10;
      if (!paintArt(ctx, art, false, (skin) => skin.drawQuantumTurret(ctx, turretX, turretY))) {
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(turretX, turretY, 22, 20, 4);
        ctx.fill();
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#60a5fa';
        ctx.beginPath();
        ctx.arc(turretX + 6, turretY + 10, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const floorY = zone.floorY ?? 320;
      const spots: Array<[string, { x: number; w: number }]> = [
        ['A', zone.spotA ?? { x: zone.x, w: zone.w / 2 }],
        ['B', zone.spotB ?? { x: zone.x + zone.w / 2, w: zone.w / 2 }],
      ];
      for (const [label, spot] of spots) {
        ctx.strokeStyle = `rgba(${ink.quantumGuideRgb}, 0.45)`;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(spot.x + 2, floorY + 2);
        ctx.lineTo(spot.x + spot.w - 2, floorY + 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = ink.zoneLabel;
        ctx.textAlign = 'center';
        ctx.fillText(label, spot.x + spot.w / 2, floorY + 18);
      }
    }
  }
  ctx.restore();
}

function drawQuantumHazards(
  ctx: CanvasRenderingContext2D,
  hazards: EvaluatedQuantumHazard[],
  ink: RenderInk = CLASSIC_INK,
  art: RenderSkin | null = null
): void {
  if (hazards.length === 0) return;
  ctx.save();
  for (const qh of hazards) {
    if (paintArt(ctx, art, false, (skin) => skin.drawQuantumHazard(ctx, qh))) continue;
    const isReal = qh.visual === 'collapsed-real';
    const rgb = isReal ? ink.quantumRealRgb : ink.quantumAltRgb;

    if (qh.kind === 'skimmer') {
      const midY = qh.y + qh.h / 2;
      ctx.strokeStyle = `rgba(${rgb}, ${(qh.alpha * 0.42).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(qh.x + qh.w - 2, midY);
      ctx.lineTo(qh.x + qh.w + 42, midY);
      ctx.stroke();

      if (isReal) {
        ctx.shadowColor = `rgba(${ink.quantumRealRgb}, 0.65)`;
        ctx.shadowBlur = 12;
      }
      ctx.fillStyle = `rgba(${rgb}, ${qh.alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.roundRect(qh.x, qh.y, qh.w, qh.h, 6);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, qh.alpha + 0.25).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, qh.alpha + 0.35).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(qh.x + 5, midY, 2.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (qh.phase === 'dropping') {
      ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, qh.alpha + 0.35).toFixed(2)})`;
      ctx.beginPath();
      ctx.roundRect(qh.x, qh.y, qh.w, qh.h, 4);
      ctx.fill();
    } else {
      const decay = 1 - 0.35 * qh.progress;
      const bodyAlpha = Math.max(0.08, qh.alpha * (isReal ? 0.62 : 0.42) * decay);
      const edgeAlpha = Math.max(0.15, qh.alpha * 0.9 * decay);

      if (isReal) {
        ctx.shadowColor = `rgba(${ink.quantumRealRgb}, 0.45)`;
        ctx.shadowBlur = 14;
      }
      ctx.fillStyle = `rgba(${rgb}, ${bodyAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.roundRect(qh.x, qh.y, qh.w, qh.h, 6);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = `rgba(${rgb}, ${edgeAlpha.toFixed(2)})`;
      ctx.lineWidth = isReal ? 2 : 1.2;
      ctx.stroke();

      ctx.fillStyle = `rgba(${rgb}, ${edgeAlpha.toFixed(2)})`;
      ctx.fillRect(qh.x - 1, qh.y + qh.h - 6, qh.w + 2, 6);
    }
  }
  ctx.restore();
}

function drawViewportChrome(
  ctx: CanvasRenderingContext2D,
  mode: TimelineMode,
  level: LevelConfig,
  myBounds: WindowBounds,
  allWindows: Partial<Record<TimelineMode, WindowBounds>> | undefined,
  palette: TimelinePalette,
  paletteFor: (mode: TimelineMode) => TimelinePalette = (m) => getWindowPalette(level, m),
  ink: RenderInk = CLASSIC_INK
): void {
  ctx.save();

  // Highlight overlapping foreign timeline regions
  if (allWindows) {
    const otherModes: TimelineMode[] = ['past', 'present', 'future'];
    for (const otherMode of otherModes) {
      if (otherMode === mode) continue;
      if (!isWindowEnabled(level, otherMode)) continue;
      const otherBounds = allWindows[otherMode];
      if (!otherBounds) continue;
      const overlap = getOverlapRect(myBounds, otherBounds);
      if (!overlap) continue;

      const localX = overlap.x - myBounds.viewportX;
      const localY = overlap.y - myBounds.viewportY;
      const otherPalette = paletteFor(otherMode);

      if (isWindowCursed(level, otherMode)) {
        // Cursed lens: tint the overlap so the death zone is visible from this window too
        ctx.fillStyle = 'rgba(236, 72, 153, 0.16)';
        ctx.fillRect(localX, localY, overlap.w, overlap.h);
        if (overlap.w >= 70 && overlap.h >= 26) {
          ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = otherPalette.platformStroke;
          ctx.fillText('CURSED: KEEP OUT', localX + overlap.w / 2, localY + 8);
        }
      }

      ctx.strokeStyle = otherPalette.accent;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(localX + 1, localY + 1, Math.max(0, overlap.w - 2), Math.max(0, overlap.h - 2));
      ctx.setLineDash([]);
    }
  }

  // Outer neon window border
  ctx.strokeStyle = palette.borderGlow;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, Math.max(0, myBounds.width - 2), Math.max(0, myBounds.height - 2));
  ctx.restore();

  // Cursed lens warning badge (bottom centre of the cursed window itself)
  if (mode !== 'present' && isWindowCursed(level, mode)) {
    drawPillBadge(ctx, myBounds.width / 2, myBounds.height - 10, 'CURSED · KEEP OUT', palette.accent, undefined, false, ink);
  }
}

function drawTrainingDock(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  snapshot: WorldSnapshot,
  mode: TimelineMode,
  ink: RenderInk = CLASSIC_INK
): void {
  if (mode !== 'present' || level.id !== 'level-0' || snapshot.levelCleared) return;
  const step = level.tutorialSteps?.find((entry) => entry.id === snapshot.activeTutorialId);
  if (step?.trigger !== 'START' && step?.trigger !== 'PAST_OVER_DOCK') return;
  const platform = level.movingPlatforms?.[0];
  if (!platform || snapshot.worldTime < (platform.pauseForBoardingAtSec ?? 0)) return;

  ctx.save();
  ctx.strokeStyle = '#d97706';
  ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.fillRect(platform.x1 - 5, platform.y1 - 6, platform.w + 10, platform.h + 12);
  ctx.strokeRect(platform.x1 - 5, platform.y1 - 6, platform.w + 10, platform.h + 12);
  ctx.setLineDash([]);
  const centerX = platform.x1 + platform.w / 2;
  ctx.beginPath();
  ctx.moveTo(centerX, platform.y1 - 27);
  ctx.lineTo(centerX, platform.y1 - 12);
  ctx.lineTo(centerX - 5, platform.y1 - 17);
  ctx.moveTo(centerX, platform.y1 - 12);
  ctx.lineTo(centerX + 5, platform.y1 - 17);
  ctx.stroke();
  drawPillBadge(ctx, centerX, platform.y1 - 30, 'DRAG PAST HERE', '#b45309', undefined, false, ink);
  ctx.restore();
}

// ---------------------------------------------------------------- Level 5 mechanisms

const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, monospace';

function drawLockIcon(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x + 4, y, 3, Math.PI, 0);
  ctx.stroke();
  ctx.fillRect(x, y, 8, 6);
  ctx.restore();
}

function hasMechanisms(level: LevelConfig): boolean {
  return !!(
    level.switches?.length ||
    level.ladders?.length ||
    level.pressurePlates?.length ||
    level.hatches?.length ||
    level.plateLasers?.length ||
    level.balloonBox ||
    level.checkpoint ||
    level.portalOpenOnSwitch
  );
}

function computeRenderMechanisms(
  level: LevelConfig,
  snapshot: WorldSnapshot,
  allWindows: Partial<Record<TimelineMode, WindowBounds>> | undefined
): MechanismState {
  const worlds: Record<TimelineMode, EvaluatedWorld> = {
    past: evaluateWorld(level, snapshot.worldTime + getTimelineOffset(level, 'past'), snapshot.eventLog),
    present: evaluateWorld(level, snapshot.worldTime, snapshot.eventLog),
    future: evaluateWorld(level, snapshot.worldTime + getTimelineOffset(level, 'future'), snapshot.eventLog),
  };
  const windows: Partial<Record<TimelineMode, WindowBounds>> = {};
  for (const m of ['past', 'present', 'future'] as const) {
    const b = allWindows?.[m];
    if (b && isWindowEnabled(level, m)) windows[m] = b;
  }
  const ownerAt = (x: number, y: number): TimelineMode =>
    resolveTimelineAt(snapshot.worldAnchor.x + x, snapshot.worldAnchor.y + y, windows);
  return resolveMechanisms(level, snapshot.worldTime, snapshot.eventLog, worlds, ownerAt);
}

function drawHatches(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  mech: MechanismState,
  palette: TimelinePalette,
  art: RenderSkin | null = null
): void {
  ctx.save();
  for (const hatch of level.hatches ?? []) {
    const color = hatch.color ?? palette.accent;
    const open = mech.hatchOpen[hatch.id] === true;
    if (paintArt(ctx, art, false, (skin) => skin.drawHatch?.(ctx, hatch, open, color, palette) ?? false)) {
      // painted by the skin
    } else if (open) {
      // Flap swung up on its left hinge
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hatch.x, hatch.y);
      ctx.lineTo(hatch.x + 14, hatch.y - 22);
      ctx.stroke();
    } else {
      ctx.fillStyle = palette.platformFill;
      ctx.fillRect(hatch.x, hatch.y, hatch.w, hatch.h);
      ctx.fillStyle = color;
      ctx.fillRect(hatch.x, hatch.y, hatch.w, 4);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(hatch.x + 0.5, hatch.y + 0.5, hatch.w - 1, hatch.h - 1);
    }
    if (hatch.closeOnSwitch) drawLockIcon(ctx, hatch.x + hatch.w + 4, hatch.y - 12, color);
  }
  ctx.restore();
}

function drawLadders(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  snapshot: WorldSnapshot,
  mech: MechanismState,
  mode: TimelineMode,
  ink: RenderInk = CLASSIC_INK,
  art: RenderSkin | null = null
): void {
  ctx.save();
  const activeIds = new Set(mech.activeLadders.map((l) => l.id));
  for (const ladder of level.ladders ?? []) {
    const color = ladder.color ?? ink.mechanismNeutral;
    const active = activeIds.has(ladder.id);
    const left = ladderTimeLeft(ladder, snapshot.worldTime, snapshot.eventLog);
    if (!active) {
      if (ladder.appearOnSwitch) {
        // Ghost outline where the ladder will appear (or crumbled)
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = ink.mechanismGhost;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ladder.x + 0.5, ladder.y + 0.5, ladder.w - 1, ladder.h - 1);
        ctx.setLineDash([]);
      }
      continue;
    }
    const flicker = left !== null && left < 1 && Math.floor(snapshot.worldTime * 12) % 2 === 0;
    ctx.globalAlpha = flicker ? 0.35 : 1;
    if (paintArt(ctx, art, false, (skin) => skin.drawLadder?.(ctx, ladder, color, !!ladder.color) ?? false)) {
      ctx.globalAlpha = 1;
      if (left !== null) {
        drawLockIcon(ctx, ladder.x + ladder.w + 4, ladder.y + 20, color);
        if (mode === 'present') {
          drawPillBadge(ctx, ladder.x + ladder.w / 2, ladder.y - 6, `CRUMBLES ${left.toFixed(1)}s`, left < 1.5 ? '#e11d48' : color, undefined, false, ink);
        }
      }
      continue;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ladder.x + 2, ladder.y);
    ctx.lineTo(ladder.x + 2, ladder.y + ladder.h);
    ctx.moveTo(ladder.x + ladder.w - 2, ladder.y);
    ctx.lineTo(ladder.x + ladder.w - 2, ladder.y + ladder.h);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (let y = ladder.y + 10; y < ladder.y + ladder.h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(ladder.x + 2, y);
      ctx.lineTo(ladder.x + ladder.w - 2, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (left !== null) {
      drawLockIcon(ctx, ladder.x + ladder.w + 4, ladder.y + 20, color);
      if (mode === 'present') {
        drawPillBadge(ctx, ladder.x + ladder.w / 2, ladder.y - 6, `CRUMBLES ${left.toFixed(1)}s`, left < 1.5 ? '#e11d48' : color, undefined, false, ink);
      }
    }
  }
  ctx.restore();
}

function drawSwitches(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  snapshot: WorldSnapshot,
  ink: RenderInk = CLASSIC_INK,
  art: RenderSkin | null = null
): void {
  ctx.save();
  for (const sw of level.switches ?? []) {
    const color = sw.color ?? ink.mechanismNeutral;
    const hit = snapshot.eventLog.some((e) => e.type === 'SWITCH_HIT' && e.entityId === sw.id);
    // Rod up to the underside of the nearest floor above (jump switches hang from it)
    const cx = sw.x + sw.w / 2;
    let top = -Infinity;
    for (const p of level.platforms) {
      if (p.x <= cx && cx <= p.x + p.w && p.y + p.h <= sw.y) top = Math.max(top, p.y + p.h);
    }
    if (!Number.isFinite(top)) top = sw.y - 70;
    const painted = paintArt(ctx, art, false, (skin) => skin.drawSwitch?.(ctx, sw, sw.kind, hit, color, top) ?? false);
    if (!painted && sw.kind === 'jump') {
      ctx.fillStyle = ink.mechanismNeutral;
      ctx.fillRect(cx - 6, top, 12, 3);
      ctx.strokeStyle = ink.mechanismNeutral;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, top);
      ctx.lineTo(cx, sw.y);
      ctx.stroke();
    }
    if (!painted) {
      ctx.fillStyle = hit ? color : ink.switchIdleFill;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(sw.x, sw.y, sw.w, sw.h, 3);
      ctx.fill();
      ctx.stroke();
    }
    ctx.font = `bold 9px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    const label = sw.kind === 'jump' ? (hit ? 'B ✓' : 'B ↑') : hit ? '9 ✓' : '9';
    ctx.fillText(label, sw.x + sw.w / 2, sw.kind === 'jump' ? sw.y + sw.h + 9 : sw.y - 8);
  }
  ctx.restore();
}

function drawPlates(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  world: EvaluatedWorld,
  ink: RenderInk = CLASSIC_INK,
  art: RenderSkin | null = null
): void {
  ctx.save();
  for (const cfg of level.pressurePlates ?? []) {
    const plate = world.plates.find((p) => p.id === cfg.id);
    const color = cfg.color ?? ink.mechanismNeutral;
    const pressed = plate?.pressed === true;
    const onCeiling = cfg.pressedWhenBox === 'docked';
    if (!paintArt(ctx, art, false, (skin) => skin.drawPressurePlate?.(ctx, cfg, pressed, color, onCeiling) ?? false)) {
      ctx.globalAlpha = pressed ? 1 : 0.45;
      if (pressed) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
      }
      ctx.fillStyle = color;
      ctx.fillRect(cfg.x, cfg.y, cfg.w, cfg.h);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
    ctx.font = `bold 9px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    const label = cfg.id === 'plate-d' ? 'D' : cfg.id === 'plate-e' ? 'E' : '';
    if (label) ctx.fillText(label, cfg.x + cfg.w + 8, cfg.y + (cfg.pressedWhenBox === 'docked' ? 10 : -2));
  }
  ctx.restore();
}

function drawBalloonBox(
  ctx: CanvasRenderingContext2D,
  box: EvaluatedBox,
  x: number,
  y: number,
  ink: RenderInk = CLASSIC_INK,
  art: RenderSkin | null = null
): void {
  if (paintArt(ctx, art, false, (skin) => skin.drawBalloonBox?.(ctx, x, y, box.w) ?? false)) return;
  ctx.save();
  const s = box.w;
  ctx.strokeStyle = ink.mechanismNeutral;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + s / 2, y);
  ctx.lineTo(x + s / 2, y - 16);
  ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.strokeStyle = '#b91c1c';
  ctx.beginPath();
  ctx.ellipse(x + s / 2, y - 33, 13, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.beginPath();
  ctx.ellipse(x + s / 2 - 5, y - 40, 3, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a16e3e';
  ctx.strokeStyle = '#78502a';
  ctx.beginPath();
  ctx.roundRect(x, y, s, s, 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 3, y + 3);
  ctx.lineTo(x + s - 3, y + s - 3);
  ctx.moveTo(x + s - 3, y + 3);
  ctx.lineTo(x + 3, y + s - 3);
  ctx.stroke();
  ctx.restore();
}

function drawPlateLasers(
  ctx: CanvasRenderingContext2D,
  lasers: EvaluatedWorld['plateLasers'],
  art: RenderSkin | null = null
): void {
  ctx.save();
  for (const laser of lasers) {
    const color = laser.color ?? '#e11d48';
    const painted = paintArt(ctx, art, false, (skin) => skin.drawPlateLaser?.(ctx, laser, color) ?? false);
    if (!painted) {
      ctx.fillStyle = color;
      ctx.fillRect(laser.x - 7, laser.y, 14, 8);
    }
    if (!painted && laser.lethal) {
      ctx.globalAlpha = 0.25;
      ctx.fillRect(laser.x - 5, laser.y + 8, 10, laser.height - 8);
      ctx.globalAlpha = 1;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#eff6ff';
      ctx.fillRect(laser.x - 1.5, laser.y + 8, 3, laser.height - 8);
      ctx.shadowBlur = 0;
    }
    ctx.font = `bold 9px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(laser.lethal ? 'I' : 'I OFF', laser.x + 14, laser.y + 18);
  }
  ctx.restore();
}

function drawCheckpoint(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  snapshot: WorldSnapshot,
  ink: RenderInk = CLASSIC_INK
): void {
  const cp = level.checkpoint;
  if (!cp) return;
  const reached = snapshot.eventLog.some((e) => e.type === 'CHECKPOINT_REACHED' && e.entityId === cp.id);
  // Flag sits in the checkpoint's touch area (it only saves when Echo touches it)
  const px = cp.x + 6;
  const baseY = cp.y + cp.h;
  const poleTop = baseY - 38;
  const t = snapshot.worldTime;
  ctx.save();

  // Footing
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.beginPath();
  ctx.ellipse(px, baseY, 6, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.fillRect(px - 3.5, baseY - 3, 7, 3);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fillRect(px - 3.5, baseY - 3, 7, 0.8);

  // Round pole: dark left, lit right
  const pole = ctx.createLinearGradient(px - 1.5, 0, px + 1.5, 0);
  pole.addColorStop(0, '#475569');
  pole.addColorStop(0.6, '#e2e8f0');
  pole.addColorStop(1, '#94a3b8');
  ctx.fillStyle = pole;
  ctx.fillRect(px - 1.5, poleTop, 3, baseY - 3 - poleTop);

  // Waving cloth: vertical strips, each shaded by how it faces the light
  const base = reached ? [34, 197, 94] : [148, 163, 184];
  const cols = 12;
  const flagW = 22;
  const flagH = 13;
  const left = px + 1.5;
  const wave = (j: number) => t * 5.5 - j * 0.65;
  const pts: Array<{ x: number; top: number }> = [];
  let xAcc = left;
  for (let j = 0; j <= cols; j++) {
    const u = j / cols;
    const off = Math.sin(wave(j)) * 2.2 * u;
    pts.push({ x: xAcc, top: poleTop + 2 + off });
    xAcc += (flagW / cols) * (0.82 + 0.18 * Math.cos(wave(j)));
  }
  for (let j = 0; j < cols; j++) {
    const a = pts[j];
    const b = pts[j + 1];
    const light = 0.72 + 0.28 * Math.cos(wave(j + 0.5) + 0.6);
    const [r, g, bl] = base.map((c) => Math.round(Math.min(255, c * light + (light > 0.95 ? 18 : 0))));
    ctx.fillStyle = `rgb(${r}, ${g}, ${bl})`;
    const droopA = flagH - 1.2 * (j / cols);
    const droopB = flagH - 1.2 * ((j + 1) / cols);
    ctx.beginPath();
    ctx.moveTo(a.x, a.top);
    ctx.lineTo(b.x + 0.3, b.top);
    ctx.lineTo(b.x + 0.3, b.top + droopB);
    ctx.lineTo(a.x, a.top + droopA);
    ctx.closePath();
    ctx.fill();
  }
  // Seam along the pole and a small emblem
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.fillRect(left, pts[0].top, 1.2, flagH);
  const mid = pts[Math.floor(cols / 2)];
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(mid.x, mid.top + flagH / 2, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Gold finial
  const fin = ctx.createRadialGradient(px + 0.8, poleTop - 2.6, 0.3, px, poleTop - 2, 2.6);
  fin.addColorStop(0, '#fff7d6');
  fin.addColorStop(0.5, '#eab308');
  fin.addColorStop(1, '#854d0e');
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.arc(px, poleTop - 2, 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = `bold 9px ${MONO_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = reached ? ink.checkpointReachedText : ink.checkpointIdleText;
  ctx.fillText('SAVE', px + flagW + 6, poleTop + 9);
  ctx.restore();
}

function drawMechanismHints(
  ctx: CanvasRenderingContext2D,
  level: LevelConfig,
  snapshot: WorldSnapshot,
  world: EvaluatedWorld,
  mech: MechanismState,
  ink: RenderInk = CLASSIC_INK
): void {
  const echo = snapshot.echo;
  if (echo.dead || snapshot.levelCleared) return;
  const cx = echo.x + ECHO_WIDTH / 2;
  const feet = echo.y + ECHO_HEIGHT;
  const box = world.box;
  let hint: string | null = null;
  if (box && box.state === 'pedestal' && Math.abs(cx - (box.x + box.w / 2)) < 26 && Math.abs(feet - (box.y + box.h)) < 30) {
    hint = 'E: PICK UP';
  } else if (box && box.state === 'carried') {
    const plate = level.pressurePlates?.find((p) => p.id === level.balloonBox?.dropPlateId);
    if (plate && cx >= plate.x - 8 && cx <= plate.x + plate.w + 8 && Math.abs(feet - (plate.y + plate.h)) < 2) {
      hint = 'E: DROP ON D';
    }
  }
  if (!hint) {
    const ladder = mech.activeLadders.find(
      (l) => cx >= l.x - 4 && cx <= l.x + l.w + 4 && Math.abs(feet - (l.y + l.h)) < 2
    );
    if (ladder) hint = 'HOLD ↑ TO CLIMB';
  }
  if (hint) drawPillBadge(ctx, cx, echo.y - 26 - (box?.state === 'carried' ? 46 : 0), hint, ink.hintAccent, undefined, false, ink);

  // Gate F held open only by PAST: show how long PAST keeps it open
  for (const hatch of level.hatches ?? []) {
    if (!hatch.openWhilePlate || !mech.hatchOpen[hatch.id]) continue;
    const owner = mech.plateOwner[hatch.openWhilePlate];
    if (owner !== 'past') continue;
    const rel = [...snapshot.eventLog].reverse().find((e) => e.type === 'BOX_RELEASED');
    if (!rel) continue;
    const left = rel.at + Math.abs(getTimelineOffset(level, 'past')) - snapshot.worldTime;
    if (left > 0) {
      drawPillBadge(ctx, hatch.x + hatch.w / 2, hatch.y + hatch.h + 26, `F OPEN ${left.toFixed(1)}s (PAST)`, hatch.color ?? '#16a34a', undefined, false, ink);
    }
  }
}

function drawLockedPortal(
  ctx: CanvasRenderingContext2D,
  portal: Rect,
  color: string,
  ink: RenderInk = CLASSIC_INK
): void {
  ctx.save();
  const cx = portal.x + portal.w / 2;
  const cy = portal.y + portal.h / 2;
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = ink.lockedPortalStroke;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, portal.w / 2, portal.h / 2, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  drawLockIcon(ctx, cx - 4, cy, color);
  ctx.font = `bold 9px ${MONO_FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText('SYNC CORE · SWITCH 9', cx, portal.y - 10);
  ctx.restore();
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  mode: TimelineMode,
  level: LevelConfig,
  snapshot: WorldSnapshot,
  myBounds: WindowBounds,
  allWindows?: Partial<Record<TimelineMode, WindowBounds>>,
  skin?: RenderSkin | null
): void {
  const art = skin && !skin.failed ? skin : null;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const viewW = Math.max(1, myBounds.width || ctx.canvas.clientWidth || level.worldWidth);
  const viewH = Math.max(1, myBounds.height || ctx.canvas.clientHeight || level.worldHeight);
  const pixelW = Math.round(viewW * dpr);
  const pixelH = Math.round(viewH * dpr);

  if (ctx.canvas.width !== pixelW || ctx.canvas.height !== pixelH) {
    ctx.canvas.width = pixelW;
    ctx.canvas.height = pixelH;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const paletteFor = (m: TimelineMode): TimelinePalette =>
    art ? art.palette(level, m) : getWindowPalette(level, m);
  const palette = paletteFor(mode);
  const ink = art ? art.ink : CLASSIC_INK;
  const modeOffsetSec = getTimelineOffset(level, mode);
  const pastOffsetAbsSec = Math.abs(getTimelineOffset(level, 'past'));
  const localT = snapshot.worldTime + modeOffsetSec;
  const world: EvaluatedWorld = evaluateWorld(level, localT, snapshot.eventLog, {
    laserSequence: snapshot.laserSequence,
    isFutureView: mode === 'future',
    worldTime: snapshot.worldTime,
  });

  // Fill background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
  bgGrad.addColorStop(0, palette.bg);
  bgGrad.addColorStop(1, palette.bgSecondary);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, viewW, viewH);

  // Translate to desktop-aligned world space
  const offsetX = snapshot.worldAnchor.x - myBounds.viewportX;
  const offsetY = snapshot.worldAnchor.y - myBounds.viewportY;

  ctx.save();
  ctx.translate(offsetX, offsetY);

  const visibleWorld: Rect = { x: -offsetX, y: -offsetY, w: viewW, h: viewH };
  if (!paintArt(ctx, art, false, (a) => a.drawBackdrop(ctx, level, mode, visibleWorld))) {
    drawCyberGrid(ctx, level, palette, offsetX, offsetY, viewW, viewH);
  }
  if (!paintArt(ctx, art, false, (a) => a.drawPlatforms(ctx, world.platforms, palette, mode))) {
    drawPlatforms(ctx, world.platforms, palette);
  }
  drawQuantumZones(ctx, level.quantumZones, palette, ink, art);
  drawMovingPlatforms(ctx, world.movingPlatforms, snapshot.worldTime, palette, mode, art, ink);
  drawTrainingDock(ctx, level, snapshot, mode, ink);
  if (!paintArt(ctx, art, false, (a) => a.drawSpikes(ctx, world.spikes, palette))) {
    drawSpikes(ctx, world.spikes, palette);
  }
  drawBridges(ctx, world.bridges, snapshot.worldTime, pastOffsetAbsSec, palette, mode, art, ink);
  drawLevers(ctx, world.levers);
  drawGates(ctx, world.gates, mode, modeOffsetSec, palette, ink);
  drawLasers(ctx, world.lasers, snapshot.worldTime, palette, art, ink);
  drawLaserSequences(ctx, world.laserSequences, snapshot.worldTime, mode, palette, ink, art);
  drawQuantumHazards(ctx, world.quantumHazards, ink, art);
  const mech = hasMechanisms(level) ? computeRenderMechanisms(level, snapshot, allWindows) : null;
  if (mech) {
    drawPlateLasers(ctx, world.plateLasers, art);
    // Hatches first so ladder badges (CRUMBLES Xs) stay readable over an open flap
    drawHatches(ctx, level, mech, palette, art);
    drawLadders(ctx, level, snapshot, mech, mode, ink, art);
    drawSwitches(ctx, level, snapshot, ink, art);
    drawPlates(ctx, level, world, ink, art);
    drawCheckpoint(ctx, level, snapshot, ink);
    if (world.box && world.box.state !== 'carried') {
      drawBalloonBox(ctx, world.box, world.box.x, world.box.y, ink, art);
    }
    // Colour tag on laser banks switched off by a switch (matches that switch)
    for (const seq of level.laserSequences ?? []) {
      if (!seq.color) continue;
      ctx.fillStyle = seq.color;
      ctx.fillRect(seq.x - 4, seq.y - 3, seq.slotWidth * seq.slotCount + 8, 3);
    }
  }
  if (mode === 'present' && level.id === 'level-4') {
    ctx.save();
    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink.instruction;
    ctx.fillText(
      "OBSERVE HAZARDS WITH FUTURE TO REVEAL THE REAL ONE — BUT DON'T TOUCH CURSED FUTURE!",
      level.worldWidth / 2,
      62
    );
    ctx.restore();
  }

  if (mech && !mech.portalOpen) {
    drawLockedPortal(
      ctx,
      level.portal,
      level.switches?.find((sw) => sw.id === level.portalOpenOnSwitch)?.color ?? '#64748b',
      ink
    );
  } else {
    drawPortal(
      ctx,
      level.portal,
      snapshot.worldTime,
      level.portalExpireSec,
      level.worldWidth,
      mode,
      art,
      ink
    );
  }
  drawEcho(ctx, snapshot.echo, snapshot.worldTime, art);
  if (mech && world.box?.state === 'carried' && !snapshot.echo.dead) {
    drawBalloonBox(ctx, world.box, snapshot.echo.x + 1, snapshot.echo.y - 25, ink, art);
  }
  if (mech && mode === 'present') drawMechanismHints(ctx, level, snapshot, world, mech, ink);

  ctx.restore();

  drawViewportChrome(ctx, mode, level, myBounds, allWindows, palette, paletteFor, ink);
}
