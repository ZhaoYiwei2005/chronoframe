/**
 * [Person 2 — feat/engine]
 * 60 FPS HTML5 Canvas renderer for PAST (-2.0s), PRESENT (0.0s), and FUTURE (+4.0s).
 * Uses desktop-coordinate translation so all 3 windows stay pixel-aligned.
 */

import {
  getTimelineOffset,
  isWindowEnabled,
  LevelConfig,
  QuantumZoneConfig,
  Rect,
  TimelineMode,
} from '../shared/types';
import { WindowBounds, WorldSnapshot } from '../shared/protocol';
import { getOverlapRect } from '../sync/overlap';
import { PALETTES, TimelinePalette } from './constants';
import {
  EvaluatedGate,
  EvaluatedLever,
  EvaluatedMovingPlatform,
  EvaluatedQuantumHazard,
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

function drawMovingPlatforms(
  ctx: CanvasRenderingContext2D,
  movingPlatforms: EvaluatedMovingPlatform[],
  worldTime: number,
  palette: TimelinePalette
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

    drawTemplePlatforms(ctx, [mp], true);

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
        palette.accent
      );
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
      const sign = modeOffsetSec >= 0 ? '+' : '';
      const label = mode === 'future' ? `OPEN (${sign}${modeOffsetSec.toFixed(1)}s)` : 'OPEN';
      drawPillBadge(ctx, badgeCenterX, badgeBottomY, label, mode === 'future' ? '#7c3aed' : '#059669');
    }
  }
  ctx.restore();
}

function drawQuantumZones(
  ctx: CanvasRenderingContext2D,
  zones: QuantumZoneConfig[] | undefined,
  palette: TimelinePalette
): void {
  if (!zones || zones.length === 0) return;
  ctx.save();
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    const centerX = zone.x + zone.w / 2;

    // Zone header badge
    ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = palette.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`ZONE ${i + 1}`, centerX, Math.max(56, zone.y - 16));

    // Faint bracketed zone frame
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

      // Subtle flight lanes
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.18)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      for (const ly of [lowY, highY]) {
        ctx.beginPath();
        ctx.moveTo(endX, ly);
        ctx.lineTo(launchX + 12, ly);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Pair launcher housing
      const turretX = launchX + 12;
      const turretY = (lowY + highY) / 2 - 10;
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
    } else {
      const floorY = zone.floorY ?? 320;
      const spots: Array<[string, { x: number; w: number }]> = [
        ['A', zone.spotA ?? { x: zone.x, w: zone.w / 2 }],
        ['B', zone.spotB ?? { x: zone.x + zone.w / 2, w: zone.w / 2 }],
      ];
      for (const [label, spot] of spots) {
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(spot.x + 2, floorY + 2);
        ctx.lineTo(spot.x + spot.w - 2, floorY + 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = '#334155';
        ctx.textAlign = 'center';
        ctx.fillText(label, spot.x + spot.w / 2, floorY + 18);
      }
    }
  }
  ctx.restore();
}

function drawQuantumHazards(ctx: CanvasRenderingContext2D, hazards: EvaluatedQuantumHazard[]): void {
  if (hazards.length === 0) return;
  ctx.save();
  for (const qh of hazards) {
    const isReal = qh.visual === 'collapsed-real';
    const rgb = isReal ? '225, 29, 72' : '59, 130, 246';

    if (qh.kind === 'skimmer') {
      const midY = qh.y + qh.h / 2;
      // Vapor trail
      ctx.strokeStyle = `rgba(${rgb}, ${(qh.alpha * 0.42).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(qh.x + qh.w - 2, midY);
      ctx.lineTo(qh.x + qh.w + 42, midY);
      ctx.stroke();

      // Capsule body
      if (isReal) {
        ctx.shadowColor = 'rgba(225, 29, 72, 0.65)';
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

      // Nose glint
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
        ctx.shadowColor = 'rgba(225, 29, 72, 0.45)';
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

      // Floor plasma bar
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
  snapshot: WorldSnapshot,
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
      if (!isWindowEnabled(level, otherMode)) continue;
      if (otherMode === 'future' && snapshot.futureStatus?.coolingDown) continue;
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

  // Outer neon window border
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
  const modeOffsetSec = getTimelineOffset(level, mode);
  const localT = snapshot.worldTime + modeOffsetSec;
  const world: EvaluatedWorld = evaluateWorld(level, localT, snapshot.eventLog, {
    isFutureView: mode === 'future',
    worldTime: snapshot.worldTime,
  });

  // Translate to desktop-aligned world space
  const offsetX = snapshot.worldAnchor.x - myBounds.viewportX;
  const offsetY = snapshot.worldAnchor.y - myBounds.viewportY;

  ctx.save();
  ctx.translate(offsetX, offsetY);

  drawTempleBackdrop(ctx, level, { x: -offsetX, y: -offsetY, w: viewW, h: viewH });
  drawTemplePlatforms(ctx, world.platforms);
  drawQuantumZones(ctx, level.quantumZones, palette);
  drawMovingPlatforms(ctx, world.movingPlatforms, snapshot.worldTime, palette);
  drawTempleSpikes(ctx, world.spikes);
  drawTempleBridges(ctx, world.bridges);
  drawLevers(ctx, world.levers);
  drawGates(ctx, world.gates, mode, modeOffsetSec, palette);
  drawTempleLasers(ctx, world.lasers, mode, snapshot.worldTime);
  drawQuantumHazards(ctx, world.quantumHazards);
  drawTemplePortal(ctx, level.portal);
  drawTempleEcho(ctx, snapshot.echo, snapshot.worldTime);

  ctx.restore();

  drawViewportChrome(ctx, mode, level, snapshot, myBounds, allWindows, palette);
}
