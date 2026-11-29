# CHRONOFRAME

**One world. Three moments. Out of sync.**

![Illustrated CHRONOFRAME timeline windows on a pale grid: amber PAST, teal PRESENT, and violet FUTURE.](docs/assets/readme-banner.svg)

**Your desktop is the puzzle.** Guide Echo to the Sync Core by dragging real browser windows across your screen. PAST and FUTURE act as lenses over PRESENT: the area they cover takes on another moment in time, changing the bridges, platforms, and hazards you can interact with.

Built for **CamHack 2026**, around the theme **Out of Sync**. A light, frosted-glass interface frames a world of graph-paper grids, teal platforms, warning-red lasers, and violet portals.

**[Play in your browser](https://zhaoyiwei2005.github.io/chronoframe/)** · **[Run locally](#run-locally)** · **[Watch the story intro](public/media/intro_story.mp4)**

## How to play

1. Open the Launch Hub in **desktop Chrome**, watch or skip the intro, and choose a level.
2. Click **Launch 2 Windows** for the tutorial, or **Launch All 3 Windows** for the later levels. If the browser blocks popups, use the individual window buttons to open the missing ones.
3. Keep PRESENT visible and drag the PAST and FUTURE windows by their title bars over the world. Their position is part of the puzzle.
4. Move Echo, read the changing hazards, and reach the **Sync Core**. Restart whenever you need another attempt.

| Window | What it does |
| --- | --- |
| **PAST** · Amber | Reveals earlier world states. Recover a bridge before it crumbles or catch a platform before it leaves. |
| **PRESENT** · Teal | Runs Echo's movement and the shared game clock. This is the world you are trying to cross. |
| **FUTURE** · Violet | Reveals later world states. Shift laser timing and read danger before it arrives. |

Time offsets and window sizes change between levels. Echo remains in the present; the lenses change the world around them. When windows overlap, the most recently focused window takes priority in the covered area. Move a lens away and that area falls back to the remaining window's timeline.

### Controls

| Action | Input |
| --- | --- |
| Move | **A / D** or **Left / Right Arrow** |
| Jump | **W**, **Up Arrow**, or **Space** |
| Restart the level | **R** or the **↺ reset button** in PRESENT |
| Move a time lens | Drag its browser window by the title bar |
| Toggle sound | The speaker button in PRESENT |

Controls work from any enabled game window. Click a game window before using the keyboard; after switching focus, release and press movement keys again if needed. Audio is muted on first launch; the speaker button toggles it and remembers your preference.

## Learn the controls, then take on four challenges

| Level | PAST / FUTURE | The challenge |
| --- | --- | --- |
| **00 · First Steps** | −1.0s / Disabled | Watch the platform depart for one second, then time freezes. Bring it back with PAST and hop aboard; after a one-second pause, time resumes. The Sync Core has no deadline. |
| **01 · Broken Bridge** | −2.0s / +4.0s | Keep a crumbling bridge intact with PAST, then align two out-of-phase lasers with FUTURE. |
| **02 · Missed Ride** | −3.0s / +2.0s | Catch a departing shuttle with PAST and carry the lens along the route. The Sync Core closes after 4.8 seconds. |
| **03 · Five Beams** | −2.0s / +4.0s | Read ahead to find the safe laser bay, survive four rounds, and escape through the final opening. |
| **04 · Quantum Strike** | −2.0s / +2.5s | Observe paired hazards to reveal the real threat, then cross from memory. The narrow pink FUTURE lens is cursed: touching it kills Echo. |

The tutorial is selected first in the Hub, followed by all four challenge levels. Level definitions, timing, and tutorial messages live in [`src/levels/`](src/levels/).

## Run locally

Use **Node.js 22** and npm, matching the deployment workflow.

```bash
npm ci
npm run dev
```

Open the local URL printed by Vite and launch the windows from the Hub. The game runs entirely in the browser; no backend or API keys are required.

For development, a viewport can also be opened directly with `/?mode=present&levelId=level-0`. Replace `present` with `past` or `future`, and use `level-0` through `level-4`. FUTURE is disabled in Level 0. Lens windows need a running PRESENT window to receive game state.

### Checks and production build

```bash
node tests/run.mjs             # Sync, engine integration, and level tests
node tests/build-harness.mjs   # Build the standalone sync harness and verify its Worker asset
npm run build                 # Type-check and build the app into dist/
npm run preview               # Serve the production build locally
```

To run a focused test file, use a command such as `node tests/run.mjs windowManager`.

### Desktop behavior

Use separate browser windows on the same desktop, with browser zoom at **100%**. The game depends on window position and overlap, so tabs alone cannot reproduce the mechanic. Keep PRESENT visible: its simulation pauses while the document is hidden. Reopening a closed lens reconnects it to the current game. Closing PRESENT ends the simulation and asks its lens windows to close; reopening PRESENT starts the level again.

Worker heartbeats keep window discovery independent of main-thread timers, but a browser can still suspend an entire page. Desktop Chrome is the intended play environment; mobile and other browser behavior may differ.

## How it works

**React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Canvas 2D · Web Audio**

PRESENT advances physics at a fixed **60 Hz** and shares snapshots over `BroadcastChannel`. PAST and FUTURE evaluate those snapshots at their level's time offsets. Window bounds map the canvases onto a shared desktop coordinate system, so moving a lens changes both what you see and which timeline governs the covered area.

| Directory | Responsibility |
| --- | --- |
| [`src/components/`](src/components/) | Launch Hub, story intro, viewport, HUD, and completion flow |
| [`src/engine/`](src/engine/) | Physics, timeline evaluation, Canvas rendering, sound effects, and music |
| [`src/sync/`](src/sync/) | Window launch/recovery, bounds, focus, input relay, snapshots, and Worker heartbeats |
| [`src/levels/`](src/levels/) | The introductory tutorial, four challenge levels, and tutorial triggers |
| [`src/shared/`](src/shared/) | Shared types and cross-window message contracts |
| [`tests/`](tests/) | Automated checks and the standalone browser sync harness |

## Deployment and project notes

The [GitHub Pages workflow](.github/workflows/deploy.yml) builds and deploys `main`, and can also be started manually. It runs `npm ci` and `npm run build` with `GITHUB_PAGES=true`, which sets the `/chronoframe/` base path, then publishes `dist/`.

- [Original project plan](PLAN.md) — architecture, team responsibilities, and early design decisions.
- [Sync implementation notes](docs/P1_SYNC_IMPLEMENTATION.md) — window lifecycle and synchronization design.
- [Sync validation record](docs/P1_SYNC_VALIDATION.md) — recorded checks and their limits.
- [Intro video tools](scripts/intro_video/README.md) — generation scripts for the bundled story video.
- [Level design sketches](docs/levels/README.md) — early ideas and concept animations; some differ from the implemented levels.

The source code is the reference for current behavior. The original plan and concept media document how the game evolved.
