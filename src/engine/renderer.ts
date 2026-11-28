/**
 * [Person 2 — feat/engine]
 * 60 FPS HTML5 Canvas renderer for PAST (-2.0s), PRESENT (0.0s), and FUTURE (+4.0s).
 * Uses desktop-coordinate translation so all 3 windows stay pixel-aligned.
 */

import {
  LevelConfig,
  TIMELINE_OFFSET_SEC,
  TimelineMode,
} from '../shared/types';
import { WindowBounds, WorldSnapshot } from '../shared/protocol';
import { getOverlapRect } from '../sync/overlap';
import { PALETTES, TimelinePalette } from './constants';
import {
  EvaluatedGate,
  EvaluatedLever,
  EvaluatedWorld,
  evaluateWorld,
} from './timeline';
import {
  drawTempleBackdrop, drawTempleBridges, drawTempleEcho, drawTempleLasers,
  drawTemplePlatforms, drawTemplePortal, drawTempleSpikes, TEMPLE_MODE,
} from './templeArt';

function drawPillBadge(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  bottomY: number,
  text: string,
  accentColor: string,
  progress?: number
): void {
  ctx.save();
  ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  const textW = ctx.measureText(text).width;
  const padX = 8;
  const boxW = Math.max(64, textW + padX * 2);
  const boxH = progress !== undefined ? 24 : 18;
  const x = centerX - boxW / 2;
  const y = bottomY - boxH;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, centerX, y + 9);

  if (progress !== undefined) {
    const barX = x + 6;
    const barY = y + 17;
    const barW = boxW - 12;
    const clamped = Math.max(0, Math.min(1, progress));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.fillRect(barX, barY, barW, 3);
    ctx.fillStyle = accentColor;
    ctx.fillRect(barX, barY, barW * clamped, 3);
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
  palette: TimelinePalette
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
      drawPillBadge(ctx, badgeCenterX, badgeBottomY, 'LOCKED', '#e11d48');
    } else if (gate.state === 'charging') {
      const pct = Math.round(gate.openRatio * 100);
      drawPillBadge(ctx, badgeCenterX, badgeBottomY, `CHARGING ${pct}%`, '#0d9488', gate.openRatio);
    } else {
      const label = mode === 'future' ? 'OPEN (+4.0s)' : 'OPEN';
      drawPillBadge(ctx, badgeCenterX, badgeBottomY, label, mode === 'future' ? '#7c3aed' : '#059669');
    }
  }
  ctx.restore();
}

function drawViewportChrome(
  ctx: CanvasRenderingContext2D,
  mode: TimelineMode,
  myBounds: WindowBounds,
  allWindows: Partial<Record<TimelineMode, WindowBounds>> | undefined,
  palette: TimelinePalette
): void {
  ctx.save();

  // Highlight overlapping foreign timeline regions
  if (allWindows) {
    const otherModes: TimelineMode[] = ['past', 'present', 'future'];
    for (const otherMode of otherModes) {
      if (otherMode === mode) continue;
      const otherBounds = allWindows[otherMode];
      if (!otherBounds) continue;
      const overlap = getOverlapRect(myBounds, otherBounds);
      if (!overlap) continue;

      const localX = overlap.x - myBounds.viewportX;
      const localY = overlap.y - myBounds.viewportY;
      const otherColor = TEMPLE_MODE[otherMode].ink;

      ctx.strokeStyle = otherColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(localX + 1, localY + 1, Math.max(0, overlap.w - 2), Math.max(0, overlap.h - 2));
      ctx.setLineDash([]);
    }
  }

  // Thin timeline tint around the visible viewport.
  ctx.strokeStyle = palette.borderGlow;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, Math.max(0, myBounds.width - 2), Math.max(0, myBounds.height - 2));
  ctx.restore();
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  mode: TimelineMode,
  level: LevelConfig,
  snapshot: WorldSnapshot,
  myBounds: WindowBounds,
  allWindows?: Partial<Record<TimelineMode, WindowBounds>>
): void {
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

  const palette = { ...PALETTES[mode], accent: TEMPLE_MODE[mode].ink, borderGlow: TEMPLE_MODE[mode].border };
  const localT = snapshot.worldTime + TIMELINE_OFFSET_SEC[mode];
  const world: EvaluatedWorld = evaluateWorld(level, localT, snapshot.eventLog);

  // Translate to desktop-aligned world space
  const offsetX = snapshot.worldAnchor.x - myBounds.viewportX;
  const offsetY = snapshot.worldAnchor.y - myBounds.viewportY;

  ctx.save();
  ctx.translate(offsetX, offsetY);

  drawTempleBackdrop(ctx, level, { x: -offsetX, y: -offsetY, w: viewW, h: viewH });
  drawTemplePlatforms(ctx, world.platforms);
  drawTemplePlatforms(ctx, world.movingPlatforms, true);
  drawTempleSpikes(ctx, world.spikes);
  drawTempleBridges(ctx, world.bridges);
  drawLevers(ctx, world.levers);
  drawGates(ctx, world.gates, mode, palette);
  drawTempleLasers(ctx, world.lasers, mode, snapshot.worldTime);
  drawTemplePortal(ctx, level.portal);
  drawTempleEcho(ctx, snapshot.echo, snapshot.worldTime);

  ctx.restore();

  drawViewportChrome(ctx, mode, myBounds, allWindows, palette);
}
