/** Ivory temple artwork. All drawing coordinates use world CSS pixels. */
import type { EchoState } from '../shared/protocol';
import type { LevelConfig, Rect, TimelineMode } from '../shared/types';
import { ECHO_HEIGHT, ECHO_WIDTH } from './constants';
import type { EvaluatedBridge, EvaluatedLaser } from './timeline';

type Context = CanvasRenderingContext2D;
type Point = readonly [number, number];
type Face = { top: string; front: string; side: string; edge: string };

export const TEMPLE_MODE = {
  past: { surface: '#f0e5d8', ink: '#875e44', border: '#cdb8a5' },
  present: { surface: '#e4ebe2', ink: '#496357', border: '#aabbb0' },
  future: { surface: '#e3ecf3', ink: '#476780', border: '#adbfcd' },
} as const satisfies Record<TimelineMode, { surface: string; ink: string; border: string }>;

const STONE: Face = { top: '#f5ebd6', front: '#e3d7bf', side: '#b4a48d', edge: '#fff3d8' };
const CORNICE: Face = { top: '#ece2cc', front: '#d2c2a9', side: '#a79b88', edge: '#f2e8d5' };
const UNDERCUT: Face = { top: '#e0d5c0', front: '#ad9f8d', side: '#958879', edge: '#e5d9c4' };
const PLINTH: Face = { top: '#ebe1cd', front: '#d6cab4', side: '#b8a891', edge: '#f3e9d7' };
const CAPITAL: Face = { top: '#f0e6d2', front: '#e2d5bb', side: '#b9a98e', edge: '#faedd5' };
const RESTORED: Face = { top: '#efe1ca', front: '#d3be9f', side: '#ae9a81', edge: '#faecd2' };
const ECHO: Face = { top: '#fffbec', front: '#f8edd4', side: '#c4b599', edge: '#fff7e3' };
const BEAM_WARM = { outer: '#ebb269', edge: '#f5d19b', core: '#fff6dd' };
const BEAM_COOL = { outer: '#a7c9db', edge: '#cbe2ed', core: '#f1fbff' };

let backdrop: HTMLImageElement | undefined;
let backdropReady: Promise<void> | undefined;

/** Image is cached per window; mock mode awaits it before its single draw. */
export function preloadTempleBackdrop(): Promise<void> {
  if (!backdropReady && typeof Image !== 'undefined') {
    const image = new Image();
    backdrop = image;
    backdropReady = new Promise<void>((resolve) => {
      image.onload = () => resolve();
      image.onerror = () => resolve();
      image.src = '/media/temple/mountain-dawn.png';
    });
  }
  return backdropReady ?? Promise.resolve();
}

export function drawTempleBackdrop(ctx: Context, level: LevelConfig, visible: Rect): void {
  void preloadTempleBackdrop();
  ctx.fillStyle = '#afbdc4';
  ctx.fillRect(visible.x, visible.y, visible.w, visible.h);
  if (!backdrop || !backdrop.complete || !backdrop.naturalWidth) return;

  // This rectangle depends on the level alone, never on viewport dimensions or time.
  const width = Math.max(1440, level.worldWidth * 1.5);
  const scale = width / 1440;
  const height = 690 * scale;
  const x = (level.worldWidth - width) / 2;
  const y = level.worldHeight * 0.235 - 152 * scale;
  const sourceHeight = Math.min(backdrop.naturalHeight, backdrop.naturalWidth * 690 / 1440);
  const sourceTop = (backdrop.naturalHeight - sourceHeight) * 0.47;
  ctx.drawImage(backdrop, 0, sourceTop, backdrop.naturalWidth, sourceHeight, x, y, width, height);
}

function polygon(ctx: Context, points: readonly Point[], fill: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function stroke(ctx: Context, a: Point, b: Point, color: string, width = 1): void {
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function oval(ctx: Context, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function contactShadow(ctx: Context, x: number, y: number, rx: number, ry: number, strength: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, 'rgba(73,68,65,' + strength + ')');
  shadow.addColorStop(1, 'rgba(73,68,65,0)');
  oval(ctx, 0, 0, 1, 1, shadow);
  ctx.restore();
}

function slab(ctx: Context, x: number, y: number, width: number, height: number, depth: number, stone: Face): void {
  const rise = depth * 32 / 38;
  const top = ctx.createLinearGradient(x, y - rise, x + width + depth, y);
  top.addColorStop(0, stone.edge);
  top.addColorStop(1, stone.top);
  polygon(ctx, [[x,y],[x+width,y],[x+width+depth,y-rise],[x+depth,y-rise]], top);
  polygon(ctx, [[x+width,y],[x+width+depth,y-rise],[x+width+depth,y-rise+height],[x+width,y+height]], stone.side);
  const front = ctx.createLinearGradient(x, y, x, y + height);
  front.addColorStop(0, stone.front);
  front.addColorStop(1, stone.side);
  ctx.fillStyle = front;
  ctx.fillRect(x, y, width, height);
  stroke(ctx,[x,y],[x+width,y],stone.edge,0.8);
}

function seam(ctx: Context, x: number, y: number, depth: number): void {
  ctx.save();
  const rise = depth * 32 / 38;
  ctx.shadowColor = 'rgba(245,188,104,0.4)';
  ctx.shadowBlur = 2.25 * ctx.getTransform().a;
  stroke(ctx,[x+2,y-1],[x+depth-4,y-rise+4],'#cda975',0.55);
  ctx.shadowBlur = 0;
  stroke(ctx,[x+depth*0.24,y-rise*0.23],[x+depth*0.68,y-rise*0.69],'#fff0c5',0.7);
  ctx.restore();
}

function column(ctx: Context, x: number, top: number, bottom: number, width: number): void {
  const half = width / 2;
  const shoulder = top + 19;
  const foot = bottom - 14;
  contactShadow(ctx, x+half+9, bottom-4, half*1.75, 4.5, 0.39);
  const shaft = ctx.createLinearGradient(x-half, shoulder, x+half+4, shoulder);
  shaft.addColorStop(0, '#e4dac5');
  shaft.addColorStop(0.24, '#fdf1d7');
  shaft.addColorStop(0.46, '#efe3ce');
  shaft.addColorStop(0.73, '#c9c0b2');
  shaft.addColorStop(1, '#a39a93');
  const outline = [[x-half*0.77,shoulder],[x+half*0.68,shoulder],[x+half,foot],[x-half,foot]] as const;
  polygon(ctx, outline, shaft);
  ctx.save();
  ctx.clip(); // polygon leaves the shaft as the current path
  const shade = ctx.createLinearGradient(x, shoulder, x, shoulder+21);
  shade.addColorStop(0, 'rgba(74,65,59,0.29)');
  shade.addColorStop(1, 'rgba(74,65,59,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(x-half-1, shoulder, width+2, 21);
  ctx.restore();
  polygon(ctx, [[x-half-4,top+8],[x+half+4,top+8],[x+half*0.68,shoulder],[x-half*0.77,shoulder]], '#dbccb0');
  slab(ctx,x-half-7,top,width+14,8,6,CAPITAL);
  slab(ctx,x-half-7,bottom-7,width+14,8,7,PLINTH);
  slab(ctx,x-half-3,bottom-12,width+6,5,5,CAPITAL);
}

export function drawTemplePlatforms(ctx: Context, platforms: readonly Rect[], moving = false): void {
  for (const p of platforms) {
    const depth = Math.min(38, Math.max(10, p.w * 0.22));
    const deck = Math.min(14, Math.max(3, p.h * 0.45));
    if (!moving && p.h >= 66 && p.w >= 56) {
      const floor = p.y+p.h-15;
      slab(ctx,p.x,floor,p.w,15,depth*0.73,PLINTH);
      const count = Math.max(1, Math.min(5, Math.round(p.w/118)));
      for (let i = 0; i < count; i++) {
        column(ctx, p.x+p.w*(i+0.5)/count, p.y+deck+11, floor, Math.min(45,p.w/count*0.47));
      }
      slab(ctx,p.x+3,p.y+deck+7,p.w-6,7,depth*0.75,UNDERCUT);
      slab(ctx,p.x+2,p.y+deck,p.w-4,7,depth*0.88,CORNICE);
    }
    slab(ctx,p.x,p.y,p.w,deck,depth,STONE);
    const slabs = Math.max(1,Math.round(p.w/118));
    for (let i = 1; i < slabs; i++) seam(ctx,p.x+p.w*i/slabs,p.y,depth);
  }
}

export function drawTempleBridges(ctx: Context, bridges: readonly EvaluatedBridge[]): void {
  for (const b of bridges) {
    if (!b.solid) {
      ctx.save();
      ctx.setLineDash([6, 6]);
      stroke(ctx,[b.x,b.y],[b.x+b.w,b.y],'#fff4dc',1.2);
      ctx.restore();
      continue;
    }
    const tiles = Math.max(1, Math.ceil(b.w / 85));
    const tileWidth = b.w / tiles;
    const depth = Math.min(38, Math.max(10,tileWidth*0.48));
    // Discrete tiles have the same flat collision line as the existing bridge.
    for (let i = 0; i < tiles; i++) {
      const x = b.x + tileWidth * i;
      slab(ctx,x,b.y,tileWidth - (i < tiles-1 ? 1 : 0),Math.min(14,b.h),depth,RESTORED);
      if (i) seam(ctx,x,b.y,depth);
    }
    if (b.crumbleRemaining !== null && b.crumbleRemaining > 0) {
      ctx.save();
      ctx.font = '600 9px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6b442a';
      ctx.fillText('CRUMBLE IN ' + b.crumbleRemaining.toFixed(1) + 's', b.x+b.w/2, b.y-depth-4);
      ctx.restore();
    }
  }
}

export function drawTempleSpikes(ctx: Context, spikes: readonly Rect[]): void {
  for (const r of spikes) {
    const teeth = Math.max(1,Math.round(r.w/17));
    const step = r.w / teeth;
    for (let i = 0; i < teeth; i++) {
      const x = r.x + step * i;
      polygon(ctx,[[x,r.y+r.h],[x+step/2,r.y],[x+step,r.y+r.h]],'#a4aab2');
      polygon(ctx,[[x,r.y+r.h],[x+step/2,r.y],[x+step*0.53,r.y+r.h]],'#e4e6e0');
    }
  }
}

export function drawTempleLasers(ctx: Context, lasers: readonly EvaluatedLaser[], mode: TimelineMode, worldTime: number): void {
  const beam = mode === 'future' ? BEAM_COOL : BEAM_WARM;
  for (const laser of lasers) {
    const { x, y, height, state } = laser;
    const bottom = y + height;
    contactShadow(ctx,x+6,bottom,17,4,0.34);
    slab(ctx,x-13,bottom-8,26,8,6,STONE);
    slab(ctx,x-13,y-10,26,10,6,STONE);
    if (state === 'idle') continue;

    ctx.save();
    if (state === 'firing') {
      ctx.shadowColor = beam.outer;
      ctx.shadowBlur = 5.2 * ctx.getTransform().a;
      stroke(ctx,[x,y],[x,bottom],beam.edge,3.4);
      ctx.shadowBlur = 0;
      stroke(ctx,[x,y],[x,bottom],beam.core,1.5);
    } else {
      // A hairline pulse communicates the non-lethal warning without a dashed ray.
      ctx.globalAlpha = 0.25 + 0.35*(0.5 + Math.sin(worldTime*12)*0.5);
      stroke(ctx,[x,y],[x,bottom],beam.edge,1.2);
      ctx.globalAlpha = 1;
      ctx.font = '600 9px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6e4b30';
      ctx.fillText(laser.timeUntilFire.toFixed(1) + 's', x, y-18);
    }
    oval(ctx,x,y,3,2.3,beam.core);
    oval(ctx,x,bottom,4,1.8,beam.edge);
    ctx.restore();
  }
}

export function drawTemplePortal(ctx: Context, portal: Rect): void {
  const x = portal.x + portal.w/2;
  const bottom = portal.y + portal.h;
  const radius = Math.min(portal.w/2,17);
  contactShadow(ctx,x+7,bottom,radius+10,4,0.38);
  oval(ctx,x,bottom-4,radius+3,4,'#e4dfca');
  const glow = ctx.createLinearGradient(x-radius,bottom-radius*2,x+radius,bottom);
  glow.addColorStop(0,'#fdfff3');
  glow.addColorStop(1,'#82969a');
  ctx.beginPath();
  ctx.ellipse(x,bottom-radius-4,radius,radius*1.16,0,0,2*Math.PI);
  ctx.strokeStyle = glow;
  ctx.lineWidth = 2.6;
  ctx.stroke();
}

export function drawTempleEcho(ctx: Context, echo: EchoState, worldTime: number): void {
  const x = echo.x + ECHO_WIDTH/2;
  if (echo.dead) {
    const spread = 5 + (worldTime * 50) % 13;
    for (let i = 0; i < 5; i++) {
      const angle = i * 2 * Math.PI / 5 + worldTime * 3;
      const y = echo.y + ECHO_HEIGHT/2 + Math.sin(angle)*spread;
      const left = x + Math.cos(angle)*spread;
      polygon(ctx,[[left,y-2],[left+2,y],[left,y+2],[left-2,y]],ECHO.top);
    }
    return;
  }
  const floor = echo.y + ECHO_HEIGHT;
  const bob = echo.grounded && Math.abs(echo.vx)>10 ? Math.abs(Math.cos(worldTime*16))*1.4 : 0;
  if (echo.grounded) {
    contactShadow(ctx,x+14,floor-1,24,4.4,0.40);
    contactShadow(ctx,x+2,floor-1,12,2.4,0.60);
  }
  const bodyWidth = ECHO_WIDTH - 6;
  const height = ECHO_HEIGHT - 4;
  const left = x-bodyWidth/2;
  const y = floor-bob;
  slab(ctx,left,y-height,bodyWidth,height,6,ECHO);
}

/** Call only with a projectile already evaluated by the timeline; drawing does not spawn it. */
export function drawTempleProjectile(ctx: Context, shot: { x: number; y: number; vx: number; vy: number; finish: 'gold' | 'silver' }): void {
  const silver = shot.finish === 'silver';
  const length = Math.hypot(shot.vx, shot.vy);
  const dx = length > 0 ? shot.vx/length : -1;
  const dy = length > 0 ? shot.vy/length : 0;
  const { x, y } = shot;
  const r = 8.5;
  const tail = ctx.createLinearGradient(x,y,x-26*dx,y-26*dy);
  tail.addColorStop(0,silver ? 'rgba(211,224,235,0.85)' : 'rgba(216,183,134,0.85)');
  tail.addColorStop(1,silver ? 'rgba(211,224,235,0)' : 'rgba(216,183,134,0)');
  polygon(ctx,[[x+dy*2,y-dx*2],[x-dy*2,y+dx*2],[x-26*dx,y-26*dy]],tail);
  const sphere = ctx.createRadialGradient(x-2.9,y-3.6,0.4,x,y,r);
  sphere.addColorStop(0,silver ? '#fcfefb' : '#fff9dc');
  sphere.addColorStop(0.56,silver ? '#dae4e7' : '#e6c68d');
  sphere.addColorStop(1,silver ? '#899aa6' : '#9e7f54');
  oval(ctx,x,y,r,r,sphere);
}
