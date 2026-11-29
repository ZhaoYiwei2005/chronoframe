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

type ArtKey = 'ruins-sky' | 'ledge' | 'bridge' | 'echo' | 'emitter' | 'portal' | 'quantum-shot-holo' | 'quantum-shot-real' | 'quantum-impact-holo' | 'quantum-impact-real';

const ART_KEYS: readonly ArtKey[] = ['ruins-sky', 'ledge', 'bridge', 'echo', 'emitter', 'portal', 'quantum-shot-holo', 'quantum-shot-real', 'quantum-impact-holo', 'quantum-impact-real'];

/** echo.png (87x102, one mid-stride frame): boot anchor, where the legs start below the cloak, and the hip. */
const ECHO_ANCHOR_X = 64;
const ECHO_ANCHOR_Y = 97;
const ECHO_LEG_TOP = 76;
const ECHO_HIP_X = 60;
/** World px Echo travels per step (half a walk cycle). */
const ECHO_STEP_PX = 13;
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

// ---------------------------------------------------------------- Echo's cape
// The painted cape is cut out of echo.png and replaced by a simulated cloth cape: it hangs
// straight down at rest and streams behind the body as Echo moves, driven by a damped spring
// (slight overshoot, like cloth) plus flutter. One simulation per canvas, so every window
// animates its own copy smoothly.
/** echo.png region that holds the painted cape (left of the back, below the shoulders). */
const CAPE_CUT_X = 55;
const CAPE_CUT_TOP = 36;
const CAPE_CUT_BOTTOM = 73;
/** Shoulder attach point in echo.png pixels. */
const CAPE_ATTACH_X = 57;
const CAPE_ATTACH_Y = 34;
const CAPE_LENGTH = 21;
const CAPE_SEGMENTS = 8;
const CAPE_STIFFNESS = 55;
const CAPE_DAMPING = 8.5;
/** How strongly running (px/s) and vertical speed (px/s) push the cape. */
const CAPE_DRAG_X = 0.0154;
const CAPE_DRAG_Y = 0.006;

interface CapeState {
  angle: number;
  vel: number;
  lastSec: number;
  facing: 1 | -1;
}

const capeStates = new WeakMap<object, CapeState>();

function nowSec(): number {
  return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
}

/** Angle from straight down (0) towards Echo's back (+): gravity plus the air rushing past. */
function capeTargetAngle(echo: EchoState): number {
  if (echo.dead) return 0;
  const back = echo.vx * echo.facing * CAPE_DRAG_X;
  const down = 1 - echo.vy * CAPE_DRAG_Y;
  return Math.max(-0.5, Math.min(2.3, Math.atan2(back, down)));
}

function stepCape(key: object, echo: EchoState): CapeState {
  const now = nowSec();
  const target = capeTargetAngle(echo);
  let st = capeStates.get(key);
  if (!st || now - st.lastSec > 0.5 || now < st.lastSec) {
    st = { angle: target, vel: 0, lastSec: now, facing: echo.facing };
    capeStates.set(key, st);
    return st;
  }
  if (echo.facing !== st.facing) {
    // Turning around: the cape starts on the other side and swings back behind.
    st.angle = -st.angle * 0.6;
    st.vel = 0;
    st.facing = echo.facing;
  }
  const dt = Math.min(0.05, now - st.lastSec);
  st.lastSec = now;
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    st.vel += ((target - st.angle) * CAPE_STIFFNESS - st.vel * CAPE_DAMPING) * h;
    st.angle += st.vel * h;
  }
  return st;
}

/** Cloth cape in Echo's facing-right local frame (origin at the boots), behind the body. */
function paintCape(ctx: CanvasRenderingContext2D, angle: number, speed: number, scale: number): void {
  const t = nowSec();
  const ax = (CAPE_ATTACH_X - ECHO_ANCHOR_X) * scale;
  const ay = (CAPE_ATTACH_Y - ECHO_ANCHOR_Y) * scale;
  const billow = Math.min(1, Math.abs(angle) / 1.1);
  const segLen = CAPE_LENGTH / CAPE_SEGMENTS;
  type Node = { x: number; y: number; nx: number; ny: number; w: number; u: number };
  const spine: Node[] = [];
  let x = ax;
  let y = ay;
  for (let i = 0; i <= CAPE_SEGMENTS; i++) {
    const u = i / CAPE_SEGMENTS;
    // Lower cloth trails more and flutters more, but sags under its own weight; a slow sway
    // keeps it alive at rest.
    const flutter = Math.sin(t * 12 - i * 1.1) * 0.12 * speed * u + Math.sin(t * 1.7 + i * 0.5) * 0.03 * u;
    const a = angle * (0.72 + 0.4 * u) - 0.3 * billow * u * u + flutter;
    const dx = -Math.sin(a);
    const dy = Math.cos(a);
    const w = 1.3 + 2.2 * u + 4.4 * u * billow;
    spine.push({ x, y, nx: -dy, ny: dx, w, u });
    x += dx * segLen;
    y += dy * segLen;
  }
  // Outer (back/top) edge ripples in the wind; inner edge stays smoother.
  const ripple = (n: Node, i: number) => Math.sin(t * 10 - i * 1.7) * 0.9 * speed * n.u;
  const outer = spine.map((n, i) => ({ x: n.x - n.nx * (n.w + ripple(n, i)), y: n.y - n.ny * (n.w + ripple(n, i)) }));
  const inner = spine.map((n) => ({ x: n.x + n.nx * n.w * 0.85, y: n.y + n.ny * n.w * 0.85 }));
  const tip = spine[spine.length - 1];

  const smooth = (pts: Array<{ x: number; y: number }>) => {
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  };
  const outline = () => {
    ctx.beginPath();
    ctx.moveTo(outer[0].x, outer[0].y);
    smooth(outer);
    // Hem: three soft scallops between the bottom corners
    const o = outer[outer.length - 1];
    const n = inner[inner.length - 1];
    const scallops = 3;
    for (let k = 1; k <= scallops; k++) {
      const f0 = (k - 0.5) / scallops;
      const f1 = k / scallops;
      const sag = 1.4 + Math.sin(t * 8 + k * 2.1) * 0.6 * speed;
      ctx.quadraticCurveTo(
        o.x + (n.x - o.x) * f0 + tip.nx * 0 + Math.sin(angle) * -sag,
        o.y + (n.y - o.y) * f0 + Math.cos(angle) * sag,
        o.x + (n.x - o.x) * f1,
        o.y + (n.y - o.y) * f1
      );
    }
    smooth([...inner].reverse());
    ctx.closePath();
  };

  const grad = ctx.createLinearGradient(ax, ay, tip.x, tip.y);
  grad.addColorStop(0, '#fcd3a6');
  grad.addColorStop(0.55, '#e8b08a');
  grad.addColorStop(1, '#c28d70');
  outline();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  outline();
  ctx.clip();
  // Underside (body side) in shade
  ctx.fillStyle = 'rgba(92, 52, 44, 0.26)';
  ctx.beginPath();
  ctx.moveTo(spine[0].x, spine[0].y);
  for (const n of spine) ctx.lineTo(n.x, n.y);
  for (let i = inner.length - 1; i >= 0; i--) ctx.lineTo(inner[i].x, inner[i].y);
  ctx.closePath();
  ctx.fill();
  // Two folds running down the cloth: a shadow line with a lit line beside it
  for (const f of [0.35, 0.72]) {
    const fold = spine.map((n, i) => ({
      x: n.x - n.nx * (n.w + ripple(n, i)) * f,
      y: n.y - n.ny * (n.w + ripple(n, i)) * f,
    }));
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = 'rgba(120, 70, 55, 0.32)';
    ctx.beginPath();
    ctx.moveTo(fold[1].x, fold[1].y);
    smooth(fold.slice(1));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 236, 210, 0.28)';
    ctx.beginPath();
    ctx.moveTo(fold[1].x - 0.6, fold[1].y - 0.4);
    smooth(fold.slice(1).map((p) => ({ x: p.x - 0.6, y: p.y - 0.4 })));
    ctx.stroke();
  }
  ctx.restore();

  // Lit rim along the back edge (light from the upper right)
  ctx.strokeStyle = 'rgba(255, 233, 204, 0.7)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(outer[0].x, outer[0].y);
  smooth(outer);
  ctx.stroke();
}

/** Clip to echo.png minus the painted cape (destination coordinates). */
function clipOutPaintedCape(ctx: CanvasRenderingContext2D, left: number, top: number, w: number, h: number, scale: number): void {
  ctx.beginPath();
  ctx.rect(left, top, w * scale, CAPE_CUT_TOP * scale);
  ctx.rect(left + CAPE_CUT_X * scale, top + CAPE_CUT_TOP * scale, (w - CAPE_CUT_X) * scale, (CAPE_CUT_BOTTOM - CAPE_CUT_TOP) * scale);
  ctx.rect(left, top + CAPE_CUT_BOTTOM * scale, w * scale, (h - CAPE_CUT_BOTTOM) * scale);
  ctx.clip();
}

// ---------------------------------------------------------------- Level 5 mechanisms
// Same materials as the hazard hardware (stone, brass, ivory filament, light from the upper
// right). The level's colour match (orange B/ladder 5, green D/F, blue E/laser I, gold 9/C)
// survives as lacquer and gem inlays so triggers still read against what they control.
const WOOD_DARK = '#33281f';
const WOOD_MID = '#5b4636';
const BRASS_LIT = '#c9a274';

function hexToRgb(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '255, 241, 213';
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/** A coloured inlay that glows when lit. */
function paintGem(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, lit: boolean): void {
  ctx.save();
  if (lit) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 9;
  }
  ctx.globalAlpha *= lit ? 1 : 0.55;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  if (lit) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = FILAMENT;
    ctx.globalAlpha *= 0.7;
    ctx.fillRect(x + 1, y, Math.max(0, w - 2), Math.min(1, h));
  }
  ctx.restore();
}

/** Wooden rail or rung with a lit upper/right edge and an occluded lower/left edge. */
function paintTimber(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, vertical: boolean): void {
  ctx.fillStyle = WOOD_MID;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = STONE_LIT;
  ctx.globalAlpha = 0.55;
  if (vertical) ctx.fillRect(x + w - 1, y, 1, h);
  else ctx.fillRect(x, y, w, 0.8);
  ctx.fillStyle = WOOD_DARK;
  ctx.globalAlpha = 0.9;
  if (vertical) ctx.fillRect(x, y, 1, h);
  else ctx.fillRect(x, y + h - 0.8, w, 0.8);
  ctx.globalAlpha = 1;
}

/** Vertical light column in any colour (laser I uses its blue). */
function paintTintedBeam(ctx: CanvasRenderingContext2D, x: number, top: number, height: number, color: string): void {
  const rgb = hexToRgb(color);
  const halo = ctx.createLinearGradient(x - 9, 0, x + 9, 0);
  halo.addColorStop(0, `rgba(${rgb}, 0)`);
  halo.addColorStop(0.5, `rgba(${rgb}, 0.4)`);
  halo.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = halo;
  ctx.fillRect(x - 9, top, 18, height);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.8;
  ctx.fillRect(x - 3, top, 6, height);
  ctx.globalAlpha = 1;
  ctx.fillStyle = FILAMENT;
  ctx.fillRect(x - 0.625, top, 1.25, height);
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

    drawQuantumTurret() {
      return true;
    },

    drawQuantumHazard(ctx, hazard: EvaluatedQuantumHazard) {
      if (hazard.visual === 'collapsed-ghost') return true;
      const material = hazard.visual === 'collapsed-real' ? 'real' : 'holo';
      const blast = hazard.kind === 'strike' && hazard.phase === 'active';
      const atlas = art(`quantum-${blast ? 'impact' : 'shot'}-${material}`);
      if (!atlas) return false;

      const { x, y, w, h, progress } = hazard;
      const frameCount = blast ? 45 : 32;
      const frame = Math.min(frameCount - 1, Math.floor(Math.max(0, progress) * frameCount));
      const column = frame % 8;
      const row = Math.floor(frame / 8);
      if (blast) {
        // First 286 source rows span the hazard; remaining rows contain floor reflection.
        ctx.drawImage(atlas, column * 122, row * 290, 122, 290, x, y, w, h * 290 / 286);
      } else {
        const falling = hazard.kind === 'strike';
        ctx.translate(x, falling ? y + h : y);
        if (falling) ctx.rotate(-Math.PI / 2);
        // The first 80 source pixels are the body. Only the wake extends past the hitbox.
        ctx.drawImage(atlas, column * 160, row * 65, 160, 65, 0, 0,
          (falling ? h : w) * 2, falling ? w : h);
      }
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

    drawLadder(ctx, ladder, color, tinted) {
      // Timber rails and rungs; a lacquered tie every third rung carries the colour match.
      const railW = 3.5;
      const rails = [ladder.x + 1, ladder.x + ladder.w - 1 - railW];
      for (let y = ladder.y + 10; y < ladder.y + ladder.h; y += 16) {
        paintTimber(ctx, ladder.x + 2, y - 1.25, ladder.w - 4, 2.5, false);
      }
      for (const rx of rails) paintTimber(ctx, rx, ladder.y, railW, ladder.h, true);
      if (tinted) {
        ctx.fillStyle = color;
        for (let y = ladder.y + 10, i = 0; y < ladder.y + ladder.h; y += 16, i++) {
          if (i % 3 !== 0) continue;
          for (const rx of rails) {
            ctx.fillRect(rx - 0.5, y - 2.5, railW + 1, 5);
            ctx.fillStyle = 'rgba(255, 241, 213, 0.35)';
            ctx.fillRect(rx + railW - 0.5, y - 2.5, 1, 5);
            ctx.fillStyle = color;
          }
        }
      }
      return true;
    },

    drawHatch(ctx, hatch, open, color) {
      // Brass frame on both sides of the hole either way.
      ctx.fillStyle = BRASS;
      ctx.fillRect(hatch.x, hatch.y, 2, hatch.h);
      ctx.fillRect(hatch.x + hatch.w - 2, hatch.y, 2, hatch.h);
      if (open) {
        // Stone flap swung up on its left hinge, inlay facing the room.
        ctx.save();
        ctx.translate(hatch.x + 1, hatch.y);
        ctx.rotate(-1.05);
        paintStoneBlock(ctx, 0, -6, hatch.w - 2, 6, 31);
        paintGem(ctx, 4, -4, hatch.w - 10, 1.5, color, false);
        ctx.restore();
      } else {
        paintStoneBlock(ctx, hatch.x + 1, hatch.y, hatch.w - 2, hatch.h, 17);
        paintGem(ctx, hatch.x + 4, hatch.y + 3, hatch.w - 8, 2, color, true);
      }
      ctx.fillStyle = BRASS_LIT;
      ctx.beginPath();
      ctx.arc(hatch.x + 2, hatch.y + 1, 1.8, 0, Math.PI * 2);
      ctx.fill();
      return true;
    },

    drawPressurePlate(ctx, plate, pressed, color, onCeiling) {
      // Recessed brass plate in a dark stone housing; the gem lights while pressed.
      const sink = pressed ? 1.2 : 0;
      const housing = { x: plate.x - 3, y: onCeiling ? plate.y : plate.y - 1, w: plate.w + 6, h: plate.h + 1 };
      ctx.fillStyle = STONE_OCCLUDED;
      ctx.fillRect(housing.x, housing.y, housing.w, housing.h);
      ctx.strokeStyle = BRASS;
      ctx.lineWidth = 1;
      ctx.strokeRect(housing.x + 0.5, housing.y + 0.5, housing.w - 1, housing.h - 1);
      const faceY = onCeiling ? plate.y + plate.h - 2.5 - sink : plate.y - 1 + sink;
      ctx.fillStyle = BRASS;
      ctx.fillRect(plate.x, faceY, plate.w, 2.5);
      ctx.fillStyle = BRASS_LIT;
      ctx.fillRect(plate.x, onCeiling ? faceY + 2 : faceY, plate.w, 0.6);
      paintGem(ctx, plate.x + 6, faceY + 0.7, plate.w - 12, 1.2, color, pressed);
      if (pressed) {
        const gy = onCeiling ? plate.y + plate.h + 2 : plate.y - 2;
        const glow = ctx.createRadialGradient(plate.x + plate.w / 2, gy, 0, plate.x + plate.w / 2, gy, plate.w * 0.6);
        glow.addColorStop(0, `rgba(${hexToRgb(color)}, 0.35)`);
        glow.addColorStop(1, `rgba(${hexToRgb(color)}, 0)`);
        ctx.fillStyle = glow;
        ctx.fillRect(plate.x - plate.w * 0.1, gy - plate.w * 0.3, plate.w * 1.2, plate.w * 0.6);
      }
      return true;
    },

    drawBalloonBox(ctx, x, y, size) {
      const cx = x + size / 2;
      const by = y - 33;
      // Cord with a little slack
      ctx.strokeStyle = 'rgba(255, 241, 213, 0.8)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.quadraticCurveTo(cx + 3, y - 8, cx, by + 16);
      ctx.stroke();
      // Weathered cloth balloon lit from the upper right
      const cloth = ctx.createRadialGradient(cx + 5, by - 7, 1, cx, by, 18);
      cloth.addColorStop(0, '#e9a07c');
      cloth.addColorStop(0.45, '#b4523f');
      cloth.addColorStop(1, '#5c2a2b');
      ctx.fillStyle = cloth;
      ctx.beginPath();
      ctx.ellipse(cx, by, 12, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 219, 168, 0.55)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(cx, by, 12, 16, 0, -1.2, 0.6);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 241, 213, 0.5)';
      ctx.beginPath();
      ctx.ellipse(cx + 4.5, by - 8, 2.2, 4, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7a3530';
      ctx.beginPath();
      ctx.moveTo(cx - 2, by + 17.5);
      ctx.lineTo(cx + 2, by + 17.5);
      ctx.lineTo(cx, by + 15);
      ctx.closePath();
      ctx.fill();
      // Brass-bound crate
      ctx.fillStyle = WOOD_MID;
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = WOOD_DARK;
      for (let py = y + size / 3; py < y + size - 1; py += size / 3) ctx.fillRect(x, py, size, 1);
      ctx.fillRect(x, y + size - 2, size, 2);
      ctx.fillStyle = STONE_LIT;
      ctx.globalAlpha = 0.6;
      ctx.fillRect(x, y, size, 1);
      ctx.fillRect(x + size - 1, y, 1, size - 2);
      ctx.globalAlpha = 1;
      ctx.fillStyle = BRASS_LIT;
      for (const [bx, byy] of [[x, y], [x + size - 4, y], [x, y + size - 4], [x + size - 4, y + size - 4]] as const) {
        ctx.fillRect(bx, byy, 4, 1.5);
        ctx.fillRect(bx + (bx === x ? 0 : 2.5), byy, 1.5, 4);
      }
      return true;
    },

    drawSwitch(ctx, sw, kind, hit, color, rodTop) {
      const cx = sw.x + sw.w / 2;
      if (kind === 'jump') {
        // Brass bracket under the floor above, chain down to the switch
        paintStoneBlock(ctx, cx - 6, rodTop, 12, 4, 53);
        ctx.fillStyle = BRASS_LIT;
        ctx.beginPath();
        ctx.arc(cx, rodTop + 4.5, 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = BRASS;
        ctx.lineWidth = 1;
        for (let y = rodTop; y < sw.y - 1; y += 4) {
          ctx.beginPath();
          ctx.ellipse(cx, y + 2, 1.2, 2, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      // Brass housing with a lacquered face that lights once struck
      ctx.fillStyle = STONE_OCCLUDED;
      ctx.beginPath();
      ctx.roundRect(sw.x - 1, sw.y - 1, sw.w + 2, sw.h + 2, 3);
      ctx.fill();
      ctx.fillStyle = BRASS;
      ctx.beginPath();
      ctx.roundRect(sw.x, sw.y, sw.w, sw.h, 2.5);
      ctx.fill();
      ctx.fillStyle = BRASS_LIT;
      ctx.fillRect(sw.x + 2, sw.y, sw.w - 4, 0.8);
      paintGem(ctx, sw.x + 2.5, sw.y + (kind === 'jump' ? 2.5 : 1), sw.w - 5, Math.max(1.2, sw.h - (kind === 'jump' ? 5 : 2)), color, hit);
      return true;
    },

    drawPlateLaser(ctx, laser, color) {
      // Stone housing with a coloured aperture; the beam is the same light column, in its colour.
      paintStoneBlock(ctx, laser.x - 8, laser.y, 16, 10, 41);
      ctx.fillStyle = STONE_OCCLUDED;
      ctx.beginPath();
      ctx.ellipse(laser.x, laser.y + 10, 5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = BRASS;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = laser.lethal ? color : BRONZE_IDLE;
      ctx.beginPath();
      ctx.ellipse(laser.x, laser.y + 10, 3.6, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      if (laser.lethal) {
        paintTintedBeam(ctx, laser.x, laser.y + 11, laser.height - 11, color);
        const glow = ctx.createRadialGradient(laser.x, laser.y + laser.height, 0, laser.x, laser.y + laser.height, 11);
        glow.addColorStop(0, 'rgba(255, 241, 213, 0.7)');
        glow.addColorStop(1, `rgba(${hexToRgb(color)}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(laser.x, laser.y + laser.height - 0.5, 11, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      return true;
    },

    drawEcho(ctx, echo: EchoState, _worldTime) {
      const sprite = art('echo');
      if (!sprite) return false;
      const scale = 40 / 90;
      const footX = echo.x + ECHO_WIDTH / 2;
      const footY = echo.y + ECHO_HEIGHT;
      const isMoving = Math.abs(echo.vx) > 10 && echo.grounded;
      // Walk cycle driven by distance travelled, so each step matches the ground covered.
      const stepPhase = (echo.x / ECHO_STEP_PX) * Math.PI;
      const bob = isMoving ? -1.4 * Math.abs(Math.sin(stepPhase)) : 0;

      if (echo.grounded) {
        ctx.fillStyle = 'rgba(17, 19, 25, 0.35)';
        ctx.beginPath();
        ctx.ellipse(footX, footY, 10, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Mirror about the boot anchor so the hitbox never shifts with facing.
      ctx.translate(footX, footY + bob);
      if (echo.facing < 0) ctx.scale(-1, 1);
      const w = sprite.naturalWidth;
      const h = sprite.naturalHeight;
      const left = -ECHO_ANCHOR_X * scale;
      const top = -ECHO_ANCHOR_Y * scale;

      // Simulated cape behind the body (the painted one is clipped out below).
      const cape = stepCape(ctx, echo);
      paintCape(ctx, cape.angle, Math.min(1, Math.abs(echo.vx) / 145), scale);

      ctx.save();
      clipOutPaintedCape(ctx, left, top, w, h, scale);
      if (!isMoving || h <= ECHO_LEG_TOP) {
        ctx.drawImage(sprite, left, top, w * scale, h * scale);
        ctx.restore();
        return true;
      }

      // The art is a single mid-stride frame: draw the body as is, then swing the legs strip
      // about the hip (back leg and front leg trade places each step) for a walk cycle.
      ctx.drawImage(sprite, 0, 0, w, ECHO_LEG_TOP, left, top, w * scale, ECHO_LEG_TOP * scale);
      ctx.restore();
      const c = Math.cos(stepPhase);
      const swing = (c >= 0 ? 1 : -1) * Math.max(0.35, Math.abs(c));
      ctx.translate((ECHO_HIP_X - ECHO_ANCHOR_X) * scale, 0);
      ctx.scale(swing, 1);
      ctx.drawImage(
        sprite,
        0,
        ECHO_LEG_TOP,
        w,
        h - ECHO_LEG_TOP,
        -ECHO_HIP_X * scale,
        (ECHO_LEG_TOP - ECHO_ANCHOR_Y) * scale,
        w * scale,
        (h - ECHO_LEG_TOP) * scale
      );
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
