/** Tutorial: watch departure, recover the paused platform with PAST, then ride across the gap. */
import type { LevelConfig } from '../shared/types';

export const level0: LevelConfig = {
  id: 'level-0',
  name: 'LEVEL 00: FIRST STEPS',
  worldOrigin: { x: 0, y: 0 },
  worldWidth: 720,
  worldHeight: 480,
  spawn: { x: 10, y: 280 },
  portal: { x: 670, y: 242, w: 36, h: 78 },
  windows: {
    present: { offsetSec: 0.0, width: 720, height: 480 },
    past: { offsetSec: -1.0, width: 260, height: 260 },
    future: { offsetSec: 2.0, width: 340, height: 380, enabled: false },
  },
  platforms: [
    { id: 'left-ledge', x: 0, y: 320, w: 120, h: 160 },
    { id: 'right-ledge', x: 635, y: 320, w: 85, h: 160 },
  ],
  spikes: [{ id: 'pit-spikes', x: 120, y: 375, w: 515, h: 25 }],
  brittleBridges: [],
  levers: [],
  gates: [],
  lasers: [],
  movingPlatforms: [{
    id: 'tutorial-ride',
    x1: 125, y1: 320,
    x2: 545, y2: 320,
    w: 90, h: 16,
    mode: 'oneway',
    departAt: 0.0,
    speed: 80,
    waitForBoardingIn: 'past',
    pauseForBoardingAtSec: 1.0,
    boardingDelaySec: 1.0,
  }],
  tutorialSteps: [
    {
      id: 'l0-tut-1', trigger: 'START',
      message: 'The platform has left, and time is paused. Drag amber PAST (-1.0s) over the dock to bring it back. Take your time.',
      highlightWindow: 'past',
    },
    {
      id: 'l0-tut-2', trigger: 'PAST_OVER_DOCK',
      message: 'The platform is back! Keep PAST in front and use its window for controls. Move with A/D or Left/Right; jump with W, Up or Space.',
      highlightWindow: 'past',
    },
    {
      id: 'l0-tut-boarding', trigger: 'BOARDING_PAUSE',
      message: 'You are aboard! Stay on the platform with PAST in front for a moment. Time will resume, then follow the platform with PAST.',
      highlightWindow: 'past',
    },
    {
      id: 'l0-tut-3', trigger: 'ON_MOVING_PLATFORM',
      message: 'Time is moving again! Keep PAST over the platform as it crosses the gap. If you fall, the introduction will restart.',
      highlightWindow: 'past',
    },
    {
      id: 'l0-tut-4', trigger: 'CROSSED_PIT',
      message: 'Great! Walk right into SYNC CORE to finish the tutorial.',
    },
    {
      id: 'l0-tut-5', trigger: 'LEVEL_COMPLETE',
      message: 'TUTORIAL COMPLETE! Ready for Level 1.',
    },
  ],
};
