import assert from 'node:assert/strict';
import test from 'node:test';
import { renderFrame } from '../src/engine/renderer';
import { drawTempleLasers, preloadTempleBackdrop } from '../src/engine/templeArt';
import type { EvaluatedLaser } from '../src/engine/timeline';
import { createInitialSnapshot } from '../src/engine/physics';
import { level1 } from '../src/levels/level1';
import type { WindowBounds } from '../src/shared/protocol';

type Call = { name: string; args: unknown[] };

function fakeCanvas() {
  const calls: Call[] = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({
    canvas: { width: 0, height: 0, clientWidth: 0, clientHeight: 0 },
    lineWidth: 1,
  }, {
    get(target, name: string) {
      if (name in target) return Reflect.get(target, name);
      return (...args: unknown[]) => {
        calls.push({ name, args });
        if (name === 'getTransform') return { a: 1 };
        if (name === 'measureText') return { width: 24 };
        if (name === 'createLinearGradient' || name === 'createRadialGradient') return gradient;
      };
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

test('each viewport draws the same world-space background rectangle after translating its own origin', async () => {
  const previousImage = globalThis.Image;
  class TestImage {
    complete = true;
    naturalWidth = 1672;
    naturalHeight = 941;
    onload: () => void = () => {};
    set src(_path: string) { this.onload(); }
  }
  globalThis.Image = TestImage as unknown as typeof Image;
  try {
    await preloadTempleBackdrop();
    const snapshot = createInitialSnapshot(level1, {x: 334, y: 227});
    const seen: unknown[][] = [];
    for (const [mode, x, y, width, height] of [
      ['present', 334, 227, 720, 480],
      ['past', 441, 249, 340, 340],
      ['future', 693, 313, 340, 380],
    ] as const) {
      const { ctx, calls } = fakeCanvas();
      const bounds: WindowBounds = {mode, viewportX:x, viewportY:y, width, height, focusedAt:0, aliveAt:0};
      renderFrame(ctx, mode, level1, snapshot, bounds);
      const image = calls.findIndex((call) => call.name === 'drawImage');
      assert.ok(image > 0);
      assert.deepEqual(calls.find((call) => call.name === 'translate')!.args, [334-x,227-y]);
      assert.deepEqual(calls.find((call) => call.name === 'setTransform')!.args, [1,0,0,1,0,0]);
      assert.equal(ctx.canvas.width,width);
      assert.equal(ctx.canvas.height,height);
      seen.push(calls[image].args.slice(1));
    }
    assert.deepEqual(seen[0],seen[1]);
    assert.deepEqual(seen[1],seen[2]);
  } finally {
    globalThis.Image = previousImage;
  }
});

test('idle rays stay dark, warnings are hairlines and firing beams are solid without stroke dashes', () => {
  const base: EvaluatedLaser = { id:'laser', x:23, y:42, height:90, period:8,
    fireDuration:6.5, phaseOffset:0, state:'idle', lethal:false, timeUntilFire:0.8,
    warningIntensity:0.4, fireProgress:0 };
  for (const state of ['idle','warning','firing'] as const) {
    const { ctx, calls } = fakeCanvas();
    drawTempleLasers(ctx,[{ ...base,state,lethal:state==='firing' }],'present',1.1);
    assert.deepEqual(calls.filter((call) => call.name === 'setLineDash'),[]);
    const rays = calls.filter((call) => call.name === 'lineTo' && call.args[0] === 23 && call.args[1] === 132);
    assert.equal(rays.length,{idle:0,warning:1,firing:2}[state]);
    assert.equal(calls.some((call) => call.name === 'fillText'),state==='warning');
  }
});
