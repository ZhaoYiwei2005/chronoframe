/// <reference types="vite/client" />
/**
 * [Person 4 — feat/ui-story]
 * Opt-in "Fragments of Memory" art layer for renderFrame. Loaded with a dynamic import only
 * after the player turns the Hub switch on, so Classic never requests any of these images.
 * Paints only: geometry, hitboxes and timing all come from the same evaluated world.
 */

import type { EchoState } from '../shared/protocol';
import type { LevelConfig, Rect, TimelineMode } from '../shared/types';
import { CURSED_FUTURE_PALETTE, ECHO_HEIGHT, ECHO_WIDTH, getFragmentsWindowPalette, TimelinePalette } from './constants';
import type { RenderInk, RenderSkin } from './renderer';
import type { EvaluatedLaser, EvaluatedLaserSequence, EvaluatedQuantumHazard } from './timeline';

type ArtKey = 'ruins-sky' | 'ledge' | 'bridge' | 'echo' | 'emitter' | 'portal';

const ART_KEYS: readonly ArtKey[] = ['ruins-sky', 'ledge', 'bridge', 'echo', 'emitter', 'portal'];
const ART_SETTLE_TIMEOUT_MS = 4000;

interface ArtEntry {
  img: HTMLImageElement | null;
  state: 'loading' | 'ready' | 'error';
  settled: Promise<void>;
}

// One cache per browsing context; a failed image is never re-requested.
const artCache = new Map<ArtKey, ArtEntry>();

function artUrl(key: ArtKey): string {
  return `${import.meta.env?.BASE_URL ?? '/'}media/fragments/${key}.png`;
}

function loadArt(key: ArtKey): ArtEntry {
  const cached = artCache.get(key);
  if (cached) return cached;

  if (typeof Image === 'undefined') {
    const entry: ArtEntry = { img: null, state: 'error', settled: Promise.resolve() };
    artCache.set(key, entry);
    return entry;
  }

  const img = new Image();
  img.decoding = 'async';
  const entry: ArtEntry = { img, state: 'loading', settled: Promise.resolve() };
  entry.settled = new Promise<void>((resolve) => {
    img.onload = () => {
      entry.state = img.naturalWidth > 0 ? 'ready' : 'error';
      resolve();
    };
    img.onerror = () => {
      entry.state = 'error';
      resolve();
    };
  });
  img.src = artUrl(key);
  artCache.set(key, entry);
  return entry;
}

function art(key: ArtKey): HTMLImageElement | null {
  const entry = loadArt(key);
  return entry.state === 'ready' ? entry.img : null;
}

// Background-layer tints from the approved demo (applied in world space, never on the canvas element).
const TINTS: Record<TimelineMode, { color: string; alpha: number }> = {
  past: { color: '#f4a14f', alpha: 0.25 },
  present: { color: '#f0d9ba', alpha: 0.025 },
  future: { color: '#5d9de4', alpha: 0.3 },
};
// A cursed FUTURE lens keeps its pink warning identity in Fragments too.
const CURSED_TINT = { color: '#ec4899', alpha: 0.24 };

const OUTER_SLATE = '#393c46';
const PLATE_FEATHER = 32;
const LEDGE_TOP_CROP = 6;

const FRAGMENTS_INK: RenderInk = {
  badgeFill: 'rgba(35, 37, 45, 0.94)',
  badgeText: '#fff6eb',
  badgeTrack: 'rgba(255, 246, 235, 0.18)',
  ghostStroke: 'rgba(255, 231, 198, 0.45)',
  ghostText: 'rgba(255, 239, 216, 0.8)',
  portalGhostStroke: 'rgba(255, 231, 198, 0.4)',
  portalGhostText: 'rgba(255, 239, 216, 0.75)',
  portalLabel: '#fff6eb',
  slotGuide: 'rgba(255, 231, 198, 0.22)',
  slotIdle: '#d9cfc4',
  slotIdleLed: '#8f877f',
  safe: '#91c6ad',
  safeText: '#91c6ad',
  safeLed: '#91c6ad',
  safeFill: 'rgba(145, 198, 173, 0.14)',
  safeStroke: 'rgba(145, 198, 173, 0.6)',
  zoneLabel: '#fff6eb',
  warningRgb: '255, 209, 142',
  quantumRealRgb: '196, 84, 64',
  quantumAltRgb: '120, 154, 185',
  quantumGuideRgb: '120, 154, 185',
  instruction: '#fff6eb',
  hintAccent: '#f3d7af',
  mechanismNeutral: '#d9cfc4',
  mechanismGhost: 'rgba(255, 231, 198, 0.35)',
  switchIdleFill: '#282c34',
  checkpointIdle: '#d9cfc4',
  checkpointIdleText: '#d9cfc4',
  checkpointReachedText: '#69d29c',
  lockedPortalStroke: 'rgba(255, 231, 198, 0.55)',
  portalCountdown: '#ecf7ff',
};

/**
 * One world-space plate per level size, identical in every lens. 720×480 maps to
 * (−240, −115, 1200, 676); taller or wider worlds scale the plate so it still covers them.
 */
function skyPlate(level: LevelConfig, sky: HTMLImageElement): Rect {
  const scale = Math.max(level.worldWidth / 720, level.worldHeight / 480);
  const w = 1200 * scale;
  const h = (w * sky.naturalHeight) / sky.naturalWidth;
  return {
    x: level.worldWidth / 2 - w / 2,
    y: level.worldHeight * (223 / 480) - h / 2,
    w,
    h,
  };
}

function featherPlate(ctx: CanvasRenderingContext2D, plate: Rect): void {
  const f = PLATE_FEATHER;
  const edges: Array<[number, number, number, number, Rect]> = [
    [plate.x, 0, plate.x + f, 0, { x: plate.x, y: plate.y, w: f, h: plate.h }],
    [plate.x + plate.w, 0, plate.x + plate.w - f, 0, { x: plate.x + plate.w - f, y: plate.y, w: f, h: plate.h }],
    [0, plate.y, 0, plate.y + f, { x: plate.x, y: plate.y, w: plate.w, h: f }],
    [0, plate.y + plate.h, 0, plate.y + plate.h - f, { x: plate.x, y: plate.y + plate.h - f, w: plate.w, h: f }],
  ];
  for (const [x0, y0, x1, y1, r] of edges) {
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, OUTER_SLATE);
    grad.addColorStop(1, 'rgba(57, 60, 70, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
}

function fillTint(
  ctx: CanvasRenderingContext2D,
  mode: TimelineMode,
  palette: TimelinePalette,
  rect: Rect,
  strength: number
): void {
  const tint = palette === CURSED_FUTURE_PALETTE ? CURSED_TINT : TINTS[mode];
  ctx.globalAlpha = tint.alpha * strength;
  ctx.fillStyle = tint.color;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.globalAlpha = 1;
}

/** Draws a deck/ledge texture clipped to `r`, with an interior 1px rim locked at r.y. */
function paintStone(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  r: Rect,
  palette: TimelinePalette,
  mode: TimelineMode,
  tileW: number
): void {
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();

  ctx.fillStyle = palette.platformFill;
  ctx.fillRect(r.x, r.y, r.w, r.h);

  // Front face starts one unit below the rim; tile the body crop below the first row.
  const srcTop = Math.min(LEDGE_TOP_CROP, img.naturalHeight - 1);
  const srcH = img.naturalHeight - srcTop;
  const rowH = (srcH * tileW) / img.naturalWidth;
  for (let ty = r.y + 1; ty < r.y + r.h; ty += rowH) {
    for (let tx = r.x; tx < r.x + r.w; tx += tileW) {
      ctx.drawImage(img, 0, srcTop, img.naturalWidth, srcH, tx, ty, tileW, rowH);
    }
  }

  ctx.fillStyle = palette.platformInner;
  ctx.fillRect(r.x, r.y + 1, r.w, r.h - 1);
  fillTint(ctx, mode, palette, r, 0.5);

  // Load-bearing top: 1px rim plus a faint half-pixel bloom (1.5px visible max).
  ctx.fillStyle = palette.platformStroke;
  ctx.fillRect(r.x, r.y, r.w, 1);
  ctx.globalAlpha = 0.35;
  ctx.fillRect(r.x, r.y + 1, r.w, 0.5);
}


// Hazard hardware lit from the upper right, matching the backdrop's shaft.
const STONE_LIT = '#dec6a4';
const STONE_FACE = '#49434a';
const STONE_OCCLUDED = '#292930';
const BRASS = '#96724f';
const BRONZE_IDLE = '#4a3c30';
const FILAMENT = '#fff1d5';
const BEAM_INNER = '#cf583e';
const BEAM_HALO_RGB = '182, 84, 54';
const WARNING_AMBER = '#ffd18e';
const SAFE_JADE = '#91c6ad';
const ENAMEL_RGB = '120, 154, 185';
const EMBER_RGB = '196, 84, 64';
const SLOT_APERTURES = [0.22, 0.5, 0.78] as const;

/** Small deterministic jitter so chipped edges hold still between frames. */
function chip(seed: number): number {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Vertical light column: graded sienna halo, vermilion body, ivory filament. */
function paintBeamColumn(
  ctx: CanvasRenderingContext2D,
  x: number,
  top: number,
  height: number,
  bodyW: number,
  haloW: number
): void {
  const halo = ctx.createLinearGradient(x - haloW, 0, x + haloW, 0);
  halo.addColorStop(0, `rgba(${BEAM_HALO_RGB}, 0)`);
  halo.addColorStop(0.5, `rgba(${BEAM_HALO_RGB}, 0.42)`);
  halo.addColorStop(1, `rgba(${BEAM_HALO_RGB}, 0)`);
  ctx.fillStyle = halo;
  ctx.fillRect(x - haloW, top, haloW * 2, height);
  ctx.fillStyle = BEAM_INNER;
  ctx.globalAlpha = 0.88;
  ctx.fillRect(x - bodyW / 2, top, bodyW, height);
  ctx.globalAlpha = 1;
  ctx.fillStyle = FILAMENT;
  ctx.fillRect(x - 0.625, top, 1.25, height);
}

/** Reflected light pooled on the floor under a beam. */
function paintFloorGlow(ctx: CanvasRenderingContext2D, x: number, floorY: number, rx: number): void {
  const glow = ctx.createRadialGradient(x, floorY, 0, x, floorY, rx);
  glow.addColorStop(0, 'rgba(255, 241, 213, 0.75)');
  glow.addColorStop(0.45, `rgba(${BEAM_HALO_RGB}, 0.45)`);
  glow.addColorStop(1, `rgba(${BEAM_HALO_RGB}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(x, floorY - 0.5, rx, rx * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Brass ring with an elliptical aperture; light stays inside the ring. */
function paintAperture(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  state: 'firing' | 'warning' | 'idle' | 'safe'
): void {
  ctx.fillStyle = STONE_OCCLUDED;
  ctx.beginPath();
  ctx.ellipse(x, y, rx + 1.2, rx * 0.5 + 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x, y, rx, rx * 0.5, 0, 0, Math.PI * 2);
  if (state === 'firing') {
    const lit = ctx.createRadialGradient(x, y, 0, x, y, rx);
    lit.addColorStop(0, FILAMENT);
    lit.addColorStop(0.55, BEAM_INNER);
    lit.addColorStop(1, 'rgba(207, 88, 62, 0.6)');
    ctx.fillStyle = lit;
  } else {
    ctx.fillStyle = state === 'warning' ? WARNING_AMBER : BRONZE_IDLE;
  }
  ctx.fill();
}

/** One chipped stone block: lit top/right bevel, dark face, occluded underside. */
function paintStoneBlock(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number): void {
  const c1 = 1 + chip(seed) * 3;
  const c2 = 1 + chip(seed + 1) * 3;
  ctx.beginPath();
  ctx.moveTo(x + c1, y);
  ctx.lineTo(x + w - c2, y);
  ctx.lineTo(x + w, y + c2);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + c1);
  ctx.closePath();
  ctx.fillStyle = STONE_FACE;
  ctx.fill();
  ctx.fillStyle = STONE_OCCLUDED;
  ctx.fillRect(x, y + h - 3, w, 3);
  ctx.strokeStyle = STONE_LIT;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + c1, y + 0.5);
  ctx.lineTo(x + w - c2, y + 0.5);
  ctx.lineTo(x + w - 0.5, y + c2);
  ctx.lineTo(x + w - 0.5, y + h - 3);
  ctx.stroke();
}

/** Normalized clock-hand outline, nose at u=0. */
const HAND_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [0, 0.5],
  [0.53, 0.05],
  [1, 0.2],
  [0.88, 0.53],
  [1, 0.8],
  [0.53, 0.95],
];

/**
 * Faceted clock hand inside a rect. `map` turns (u along the flight axis from the nose,
 * v across it) into world coordinates, so skimmers and falling shards share one shape.
 */
function paintClockHand(
  ctx: CanvasRenderingContext2D,
  map: (u: number, v: number) => [number, number],
  rgb: string,
  alpha: number,
  bodyLength: number
): void {
  const pt = (u: number, v: number) => map(u, v);

  // Two tapered ribbons behind the tail (1.3 and 0.8 body lengths).
  const ribbons: Array<[number, number, number, number]> = [
    [0.3, 0.45, 1.3, 0.28],
    [0.56, 0.68, 0.8, 0.14],
  ];
  for (const [v0, v1, len, rootAlpha] of ribbons) {
    const [ax, ay] = pt(1, v0);
    const [bx, by] = pt(1, v1);
    const [tx, ty] = pt(1 + len, (v0 + v1) / 2);
    const grad = ctx.createLinearGradient((ax + bx) / 2, (ay + by) / 2, tx, ty);
    grad.addColorStop(0, `rgba(${rgb}, ${(rootAlpha * alpha).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(tx, ty);
    ctx.lineTo(bx, by);
    ctx.closePath();
    ctx.fill();
  }

  ctx.globalAlpha = alpha;
  const outline = () => {
    ctx.beginPath();
    HAND_OUTLINE.forEach(([u, v], i) => {
      const [x, y] = pt(u, v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  };
  outline();
  ctx.fillStyle = `rgb(${rgb})`;
  ctx.fill();

  // Shadow facet below the nose-to-tail ridge.
  ctx.save();
  outline();
  ctx.clip();
  const [nx, ny] = pt(0, 0.5);
  const [hx, hy] = pt(0.88, 0.53);
  const [lx, ly] = pt(1, 0.8);
  const [sx, sy] = pt(0.53, 0.95);
  ctx.fillStyle = 'rgba(17, 19, 25, 0.38)';
  ctx.beginPath();
  ctx.moveTo(nx, ny);
  ctx.lineTo(hx, hy);
  ctx.lineTo(lx, ly);
  ctx.lineTo(sx, sy);
  ctx.closePath();
  ctx.fill();

  // Brass collar at 0.75 of the body.
  const [c0x, c0y] = pt(0.73, 0);
  const [c1x, c1y] = pt(0.77, 1);
  ctx.fillStyle = BRASS;
  ctx.fillRect(Math.min(c0x, c1x), Math.min(c0y, c1y), Math.max(1, Math.abs(c1x - c0x)), Math.max(1, Math.abs(c1y - c0y)));
  ctx.restore();

  // Ridge glint catching the scene light.
  ctx.strokeStyle = 'rgba(255, 241, 213, 0.7)';
  ctx.lineWidth = Math.max(0.6, bodyLength * 0.03);
  ctx.beginPath();
  ctx.moveTo(nx, ny);
  const [ux, uy] = pt(0.53, 0.05);
  ctx.lineTo(ux, uy);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function createFragmentsSkin(): RenderSkin {
  for (const key of ART_KEYS) loadArt(key);

  return {
    failed: false,
    ink: FRAGMENTS_INK,

    palette(level, mode) {
      return getFragmentsWindowPalette(level, mode);
    },

    drawBackdrop(ctx, level, mode, view) {
      ctx.fillStyle = OUTER_SLATE;
      ctx.fillRect(view.x, view.y, view.w, view.h);

      const sky = art('ruins-sky');
      if (sky) {
        const plate = skyPlate(level, sky);
        ctx.drawImage(sky, plate.x, plate.y, plate.w, plate.h);
        featherPlate(ctx, plate);
      }

      fillTint(ctx, mode, getFragmentsWindowPalette(level, mode), view, 1);
      return true;
    },

    drawPlatforms(ctx, platforms, palette, mode) {
      const ledge = art('ledge');
      if (!ledge) return false;
      for (const p of platforms) {
        ctx.save();
        paintStone(ctx, ledge, p, palette, mode, 318);
        ctx.restore();
      }
      return true;
    },

    drawSpikes(ctx, spikes, palette) {
      const toothW = 12;
      for (const spike of spikes) {
        const baseH = 5;
        const tipY = spike.y;
        const baseY = spike.y + spike.h - baseH;

        ctx.fillStyle = '#2f2b2e';
        ctx.fillRect(spike.x, baseY, spike.w, baseH);
        ctx.fillStyle = palette.accentMuted;
        ctx.fillRect(spike.x, baseY, spike.w, 1.5);

        const count = Math.max(1, Math.floor(spike.w / toothW));
        const actualToothW = spike.w / count;
        for (let i = 0; i < count; i++) {
          const tx = spike.x + i * actualToothW;
          const midX = tx + actualToothW / 2;

          ctx.fillStyle = '#b79b83';
          ctx.beginPath();
          ctx.moveTo(tx, baseY);
          ctx.lineTo(midX, tipY);
          ctx.lineTo(midX, baseY);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#594f50';
          ctx.beginPath();
          ctx.moveTo(midX, tipY);
          ctx.lineTo(tx + actualToothW, baseY);
          ctx.lineTo(midX, baseY);
          ctx.closePath();
          ctx.fill();

          // Warmed lit edge
          ctx.strokeStyle = '#ffdba8';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(tx + 0.5, baseY);
          ctx.lineTo(midX, tipY);
          ctx.stroke();

          // Danger tip glint
          ctx.fillStyle = '#ff6154';
          ctx.fillRect(midX - 1, tipY, 2, 3);
        }
      }
      return true;
    },

    drawDeck(ctx, deck, palette, mode, urgent) {
      const bridge = art('bridge');
      if (!bridge) return false;
      ctx.beginPath();
      ctx.rect(deck.x, deck.y, deck.w, deck.h);
      ctx.clip();
      ctx.fillStyle = palette.bridgeFill;
      ctx.fillRect(deck.x, deck.y, deck.w, deck.h);
      ctx.drawImage(bridge, deck.x, deck.y + 1, deck.w, Math.max(1, deck.h - 1));
      fillTint(ctx, mode, palette, deck, 0.5);
      if (urgent) {
        ctx.fillStyle = 'rgba(255, 97, 84, 0.32)';
        ctx.fillRect(deck.x, deck.y, deck.w, deck.h);
      }
      ctx.fillStyle = urgent ? '#ff806e' : palette.bridgeStroke;
      ctx.fillRect(deck.x, deck.y, deck.w, 1);
      return true;
    },

    drawLaserEmitter(ctx, laser: EvaluatedLaser) {
      const emitter = art('emitter');
      if (!emitter) return null;
      const h = 46;
      const w = (h * emitter.naturalWidth) / emitter.naturalHeight;
      // Nozzle (bottom centre of the cutout) sits on the evaluated beam origin.
      ctx.drawImage(emitter, laser.x - w / 2, laser.y - h, w, h);
      const state = laser.state === 'firing' ? 'firing' : laser.state === 'warning' ? 'warning' : 'idle';
      paintAperture(ctx, laser.x, laser.y - 2, 4.5, state);
      return laser.y - h;
    },

    drawLaserBeam(ctx, laser) {
      // Visible 10-unit lethal body (PHYSICS.LASER_BEAM_HALF_WIDTH = 5) with a faint halo beyond it.
      paintBeamColumn(ctx, laser.x, laser.y, laser.height, 10, 9);
      paintFloorGlow(ctx, laser.x, laser.y + laser.height, 11);
      return true;
    },

    drawSequenceGantry(ctx, seq: EvaluatedLaserSequence) {
      if (seq.slots.length === 0) return null;
      const top = seq.slots[0].y;
      const blockH = 18;
      let highest = top;
      for (const slot of seq.slots) {
        // One voussoir-like block per bay; slight height variation reads as chipped stone.
        const rise = Math.round(chip(slot.slotIndex + 7) * 3);
        const y = top - blockH - rise;
        highest = Math.min(highest, y);
        paintStoneBlock(ctx, slot.x + 0.5, y, slot.w - 1, blockH + rise, slot.slotIndex + 1);
        // Fine bronze seam between blocks.
        ctx.fillStyle = BRASS;
        ctx.fillRect(slot.x + slot.w - 0.5, y + 3, 1, blockH + rise - 3);
        const state = slot.active ? 'firing' : slot.safeIndicator ? 'safe' : 'idle';
        for (const f of SLOT_APERTURES) {
          paintAperture(ctx, slot.x + slot.w * f, top - 3, 3.2, state);
        }
      }
      return highest;
    },

    drawSequenceBay(ctx, slot, top, floorY, state, worldTime) {
      ctx.beginPath();
      ctx.rect(slot.x, top, slot.w, floorY - top);
      ctx.clip();
      if (state === 'active') {
        // The whole bay is lethal: copper veil, lit floor lip, three filaments.
        const veil = ctx.createLinearGradient(0, top, 0, floorY);
        veil.addColorStop(0, `rgba(${BEAM_HALO_RGB}, 0.42)`);
        veil.addColorStop(1, `rgba(${BEAM_HALO_RGB}, 0.28)`);
        ctx.fillStyle = veil;
        ctx.fillRect(slot.x, top, slot.w, floorY - top);
        for (const f of SLOT_APERTURES) {
          paintBeamColumn(ctx, slot.x + slot.w * f, top, floorY - top, 3, 6);
        }
        const flicker = 0.8 + 0.2 * Math.sin(worldTime * 18 + slot.slotIndex);
        ctx.globalAlpha = flicker;
        ctx.fillStyle = BEAM_INNER;
        ctx.fillRect(slot.x, floorY - 3, slot.w, 3);
        ctx.fillStyle = FILAMENT;
        ctx.fillRect(slot.x, floorY - 3, slot.w, 1);
        ctx.globalAlpha = 1;
        for (const f of SLOT_APERTURES) paintFloorGlow(ctx, slot.x + slot.w * f, floorY, 7);
      } else {
        // Safe bay: jade inlay plus a dark backing so the SAFE label reads on the bright shaft.
        ctx.fillStyle = 'rgba(145, 198, 173, 0.1)';
        ctx.fillRect(slot.x + 3, top, slot.w - 6, floorY - top);
        ctx.fillStyle = SAFE_JADE;
        ctx.fillRect(slot.x + 4, floorY - 3, slot.w - 8, 3);
        ctx.fillStyle = 'rgba(35, 37, 45, 0.86)';
        ctx.beginPath();
        ctx.roundRect(slot.x + slot.w / 2 - 17, top + 7, 34, 14, 4);
        ctx.fill();
      }
      return true;
    },

    drawQuantumTurret(ctx, x, y) {
      // Squat six-sided stone socket inside the Classic 22×20 area.
      const hex: Array<[number, number]> = [
        [x + 5, y], [x + 17, y], [x + 22, y + 10], [x + 17, y + 20], [x + 5, y + 20], [x, y + 10],
      ];
      ctx.beginPath();
      hex.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.closePath();
      ctx.fillStyle = STONE_FACE;
      ctx.fill();
      ctx.strokeStyle = STONE_OCCLUDED;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = STONE_LIT;
      ctx.beginPath();
      ctx.moveTo(x + 5, y + 0.5);
      ctx.lineTo(x + 17, y + 0.5);
      ctx.lineTo(x + 21.5, y + 10);
      ctx.stroke();
      // Bronze concentric time dial with a left-facing slit in flight-guide enamel.
      const cx = x + 11;
      const cy = y + 10;
      ctx.strokeStyle = BRASS;
      ctx.lineWidth = 1.2;
      for (const r of [6, 3.5]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = `rgb(${ENAMEL_RGB})`;
      ctx.fillRect(cx - 7, cy - 1, 6, 2);
      return true;
    },

    drawQuantumHazard(ctx, qh: EvaluatedQuantumHazard) {
      const real = qh.visual === 'collapsed-real';
      const rgb = real ? EMBER_RGB : ENAMEL_RGB;
      if (qh.kind === 'skimmer') {
        // Flies left: nose at the rect's left edge, ribbons trail to the right.
        paintClockHand(ctx, (u, v) => [qh.x + u * qh.w, qh.y + v * qh.h], rgb, qh.alpha, qh.w);
        return true;
      }
      if (qh.phase === 'dropping') {
        // Falls nose-down with its trail above.
        paintClockHand(
          ctx,
          (u, v) => [qh.x + v * qh.w, qh.y + qh.h - u * qh.h],
          rgb,
          Math.min(1, qh.alpha + 0.35),
          qh.h
        );
        return true;
      }
      // Strike blast over the full evaluated footprint, fading with existing progress.
      const decay = 1 - 0.35 * qh.progress;
      const bodyAlpha = Math.max(0.08, qh.alpha * (real ? 0.62 : 0.42) * decay);
      const edgeAlpha = Math.max(0.15, qh.alpha * 0.9 * decay);
      const wash = ctx.createLinearGradient(0, qh.y, 0, qh.y + qh.h);
      wash.addColorStop(0, `rgba(${rgb}, ${(bodyAlpha * 0.55).toFixed(3)})`);
      wash.addColorStop(1, `rgba(${rgb}, ${bodyAlpha.toFixed(3)})`);
      ctx.fillStyle = wash;
      ctx.fillRect(qh.x, qh.y, qh.w, qh.h);
      // Dust wash rising from the floor.
      ctx.fillStyle = `rgba(222, 198, 164, ${(0.18 * decay * qh.alpha).toFixed(3)})`;
      ctx.fillRect(qh.x - 2, qh.y + qh.h * 0.55, qh.w + 4, qh.h * 0.45);
      // Jagged lit stone edge along the impact line.
      const seed = qh.cycleIndex * 2 + (qh.branch === 'a' ? 0 : 1);
      const baseY = qh.y + qh.h - 6;
      ctx.beginPath();
      ctx.moveTo(qh.x - 1, qh.y + qh.h);
      const teeth = Math.max(4, Math.round(qh.w / 8));
      for (let i = 0; i <= teeth; i++) {
        const px = qh.x - 1 + ((qh.w + 2) * i) / teeth;
        const py = baseY - chip(seed * 31 + i) * 5;
        ctx.lineTo(px, py);
      }
      ctx.lineTo(qh.x + qh.w + 1, qh.y + qh.h);
      ctx.closePath();
      ctx.fillStyle = `rgba(${rgb}, ${edgeAlpha.toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(222, 198, 164, ${edgeAlpha.toFixed(3)})`;
      ctx.lineWidth = real ? 1.5 : 1;
      ctx.stroke();
      return true;
    },

    drawPortal(ctx, portal, worldTime) {
      const door = art('portal');
      if (!door) return false;
      const glow = 0.85 + Math.sin(worldTime * 2.4) * 0.15;
      ctx.shadowColor = `rgba(207, 230, 255, ${glow.toFixed(2)})`;
      ctx.shadowBlur = 18;
      // Inner frame sits on the portal rect; bottom stays on the floor line.
      ctx.drawImage(door, portal.x - 6, portal.y - 8, portal.w + 12, portal.h + 8);
      return true;
    },

    drawEcho(ctx, echo: EchoState, worldTime) {
      const sprite = art('echo');
      if (!sprite) return false;
      const scale = 40 / 90;
      const footX = echo.x + ECHO_WIDTH / 2;
      const footY = echo.y + ECHO_HEIGHT;
      const isMoving = Math.abs(echo.vx) > 10 && echo.grounded;
      const bob = isMoving ? Math.abs(Math.cos(worldTime * 16)) * -1.5 : 0;

      if (echo.grounded) {
        ctx.fillStyle = 'rgba(17, 19, 25, 0.35)';
        ctx.beginPath();
        ctx.ellipse(footX, footY, 10, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Mirror about the boot anchor so the hitbox never shifts with facing.
      ctx.translate(footX, footY + bob);
      if (echo.facing < 0) ctx.scale(-1, 1);
      ctx.drawImage(sprite, -64 * scale, -97 * scale, sprite.naturalWidth * scale, sprite.naturalHeight * scale);
      return true;
    },
  };
}

/** Resolves once every image has loaded or failed (or after a cap), so the swap happens in one frame. */
export async function loadFragmentsSkin(): Promise<RenderSkin> {
  const skin = createFragmentsSkin();
  const settled = Promise.all(ART_KEYS.map((key) => loadArt(key).settled));
  await Promise.race([settled, new Promise((resolve) => setTimeout(resolve, ART_SETTLE_TIMEOUT_MS))]);
  return skin;
}
