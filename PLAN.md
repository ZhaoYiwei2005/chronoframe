# CHRONOFRAME — Team Hackathon Plan & Repo Blueprint

> [!IMPORTANT]
> **Theme:** *Out of Sync* (Embracing the desync)  
> **Concept:** A multi-window browser puzzle-platformer where **Echo** is trapped in `PRESENT.exe (0.0s)`, and you physically drag **`PAST.exe (-2.0s)`** and **`FUTURE.exe (+4.0s)`** across your desktop to overlap timelines and stitch reality together.  
> **Milestone 1 Goal:** Complete, playable **Level 1 ("Broken Bridge")** with an opening **Background Story Video**, **one-click Launch All 3 Windows**, and **in-game interactive tutorial prompts**.  
> **Final Step:** Deploy to **AWS Amplify** once all levels & polish are complete.

---

## 1. Tech Stack & Core Decisions

| Layer | Choice | Why |
| :--- | :--- | :--- |
| **App Shell & UI** | **React + Vite + TypeScript + Tailwind CSS** | Fast HMR for 4 devs; one app serves Launch Hub (`/`) and all 3 game windows (`/?mode=present\|past\|future`). |
| **60 FPS Game Loop** | **HTML5 `<canvas>` inside `useRef`** | Silky 60 FPS rendering & desktop-coordinate clipping with zero React re-render overhead. |
| **Window Launching** | **One-click "Launch All 3 Windows"** | Single button calls `window.open` for `PRESENT`, `PAST`, and `FUTURE` at preset screen coordinates, with a clean fallback notice if Chrome asks to allow pop-ups on first visit. |
| **Multi-Window Sync** | **`BroadcastChannel` + `window.screenX/Y`** | `0ms` local tab sync at 60 FPS; works identically on `localhost` and HTTPS. |
| **Time Simulation** | **Pure Event-Sourced Timeline (`t - 2.0s` / `t + 4.0s`)** | Every object is a pure function `evaluate(localT, eventLog)`, so adding new levels or mechanics automatically works across Past, Present, and Future. |
| **Backend** | **None for core gameplay** | Zero latency, zero server failures during live demo. *(Optional stretch goal: Supabase speedrun leaderboard.)* |
| **Deployment (Last Step)** | **AWS Amplify** | 5-minute GitHub auto-deploy for static Vite builds. |

---

## 2. System Architecture

`PRESENT.exe` is the **authoritative game loop** (physics, `eventLog`, tutorial state, level progression). `PAST.exe` and `FUTURE.exe` broadcast their window bounds (`screenX/Y`, `innerWidth/Height`), focus timestamps (for Z-order), and forwarded keyboard inputs over `BroadcastChannel`, and render the world evaluated at `t - 2.0s` and `t + 4.0s`.

```mermaid
flowchart LR
    Hub["Launch Hub (/)<br/>Story Video + Launch All 3"] -->|"window.open x3"| P["PRESENT.exe (0.0s)<br/>Physics + EventLog Authority"]
    Hub -->|"window.open x3"| Past["PAST.exe (-2.0s)<br/>Viewport Renderer"]
    Hub -->|"window.open x3"| Fut["FUTURE.exe (+4.0s)<br/>Viewport Renderer"]

    Past <-->|"BroadcastChannel('chronoframe')<br/>bounds, focus, keys, snapshot"| P
    Fut <-->|"BroadcastChannel('chronoframe')<br/>bounds, focus, keys, snapshot"| P
```

---

## 3. Complete Repository Structure & Ownership

Tags indicate file owner: **`[ALL]`** (locked in Phase 0), **`[P1]`** Sync, **`[P2]`** Engine, **`[P3]`** Levels/Tutorial, **`[P4]`** Story Video/UI/AWS.

```text
chronoframe/
├── index.html                        # [ALL] Vite entry HTML
├── package.json                      # [ALL] React, Vite, TypeScript, Tailwind
├── tsconfig.json                     # [ALL] Strict TS config
├── vite.config.ts                    # [ALL] Vite config
├── amplify.yml                       # [P4]  (Final step) AWS Amplify build config
├── public/
│   └── media/
│       └── intro_story.mp4           # [P4]  Opening 25s background story video
└── src/
    ├── main.tsx                      # [ALL] React root mount
    ├── App.tsx                       # [P4]  Routes "/" -> LaunchHub, "/?mode=..." -> GameViewport
    ├── index.css                     # [P4]  Tailwind + neon window border/glitch styles
    │
    ├── shared/                       # [ALL] LOCKED CONTRACTS (edit together in Phase 0)
    │   ├── types.ts                  # LevelConfig, WorldEvent, EchoState, TutorialStep
    │   └── protocol.ts               # BroadcastChannel message union types + constants
    │
    ├── sync/                         # [P1] Multi-window launching, bounds & overlap math
    │   ├── clock.ts                  # Shared-origin timestamps for cross-window focus & heartbeats
    │   ├── windowManager.ts          # launchAllWindows(), popup-block detector, title-bar offset
    │   ├── channel.ts                # BroadcastChannel wrapper (publish/subscribe + key forwarding)
    │   └── overlap.ts                # 2D box intersection + Z-order resolveTimelineAt(x, y)
    │
    ├── engine/                       # [P2] 60 FPS timeline simulation, physics & canvas renderer
    │   ├── timeline.ts               # Pure evaluateWorld(level, localT, eventLog)
    │   ├── physics.ts                # Echo movement, jump, overlap-aware collision, respawn
    │   ├── renderer.ts               # Canvas draw loop (Amber/Cyan/Violet themes, timers, lasers)
    │   └── sound.ts                  # (Milestone 3) Web Audio API retro synth SFX
    │
    ├── levels/                       # [P3] Data-driven level configs (easy to extend!)
    │   ├── index.ts                  # Ordered LEVELS array + getLevelById()
    │   ├── level1.ts                 # Milestone 1: "Broken Bridge" + 6 interactive tutorial steps
    │   ├── level2.ts                 # Milestone 2: "Laser Weave" (sweeping laser across ±2s)
    │   ├── level3.ts                 # Milestone 2: "Three of One" (1 moving platform = 3 snapshots)
    │   └── level4.ts                 # Milestone 2: "Timeline Sandwich" (Past shield + Future floor)
    │
    └── components/                   # [P4] React UI shell, Story Video & HUD overlays
        ├── LaunchHub.tsx             # Title screen, "Launch All 3 Windows" button, Level Select
        ├── StoryIntroModal.tsx       # Auto-play intro_story.mp4 modal with [Skip] & [Replay]
        ├── PopupHelpBanner.tsx       # Fallback guide if Chrome blocks popups + Re-open buttons
        ├── GameViewport.tsx          # Mounts <canvas> ref + binds sync/engine for each window
        ├── TutorialOverlay.tsx       # Reactive bottom-bar tutorial instructions in PRESENT.exe
        └── LevelCompleteModal.tsx    # Clear time, [Next Level], and [Replay] buttons
```

---

## 4. Locked Shared Contracts (`src/shared/`)

Agree on these two files in the first 30 minutes so all 4 teammates can build in parallel without blocking each other.

### A. `src/shared/types.ts` (Data-Driven Level Schema)
Adding Level 2, 3, or 4 only requires adding a new file in `src/levels/` matching `LevelConfig` and exporting it in `src/levels/index.ts`.

```ts
export type TimelineMode = 'past' | 'present' | 'future';

export const TIMELINE_OFFSET_SEC: Record<TimelineMode, number> = {
  past: -2.0,
  present: 0.0,
  future: 2.0,
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WorldEvent {
  type: 'BRIDGE_TOUCHED' | 'LEVER_PULLED';
  entityId: string;
  at: number; // World clock time (seconds) when triggered in PRESENT
}

export type TutorialTrigger =
  | 'START'
  | 'BRIDGE_CRUMBLED'
  | 'PAST_OVER_PIT'
  | 'CROSSED_PIT'
  | 'LEVER_PULLED'
  | 'FUTURE_OVER_GATE'
  | 'LEVEL_COMPLETE';

export interface TutorialStep {
  id: string;
  trigger: TutorialTrigger;
  message: string;
  highlightWindow?: TimelineMode;
}

export interface LevelConfig {
  id: string;
  name: string;
  worldOrigin: { x: number; y: number }; // Anchored relative to PRESENT window spawn
  worldWidth: number;
  worldHeight: number;
  spawn: { x: number; y: number };
  portal: Rect;
  platforms: Array<Rect & { id: string }>;
  spikes: Array<Rect & { id: string }>;
  brittleBridges: Array<Rect & { id: string; crumbleDelay: number }>;
  levers: Array<{ id: string; x: number; y: number; targetGateId: string }>;
  gates: Array<Rect & { id: string; chargeDuration: number; stayOpenDuration?: number }>;
  lasers: Array<{
    id: string;
    x: number;
    y: number;
    height: number;
    period: number;
    fireDuration: number;
    phaseOffset: number;
  }>;
  movingPlatforms?: Array<{
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    w: number;
    h: number;
    period: number;
  }>;
  tutorialSteps?: TutorialStep[];
}
```

### B. `src/shared/protocol.ts` (`BroadcastChannel` Messages)

```ts
import { TimelineMode, WorldEvent } from './types';

export const CHANNEL_NAME = 'chronoframe-sync-v1';

export interface WindowBounds {
  mode: TimelineMode;
  viewportX: number; // screenX + left chrome border
  viewportY: number; // screenY + title bar height
  width: number;     // innerWidth
  height: number;    // innerHeight
  focusedAt: number; // getSyncTimestamp() on focus; shared-origin ms (highest = topmost)
  aliveAt: number;   // getSyncTimestamp() heartbeat; same shared-origin ms as focusedAt
}

export interface InputState {
  left: boolean;
  right: boolean;
  jump: boolean;
  restart: boolean;
}

export interface WorldSnapshot {
  levelId: string;
  worldTime: number;
  echo: { x: number; y: number; vx: number; vy: number; facing: 1 | -1; grounded: boolean; dead: boolean };
  eventLog: WorldEvent[];
  activeTutorialId: string | null;
  levelCleared: boolean;
  worldAnchor: { x: number; y: number }; // Desktop origin of level (0,0)
}

export type SyncMessage =
  | { type: 'WINDOW_BOUNDS'; payload: WindowBounds }
  | { type: 'WINDOW_CLOSED'; mode: TimelineMode }
  | { type: 'INPUT_STATE'; source: TimelineMode; payload: InputState }
  | { type: 'WORLD_SNAPSHOT'; payload: WorldSnapshot }
  | { type: 'LOAD_LEVEL'; levelId: string }
  | { type: 'RESET_LEVEL' };
```

For window focus and heartbeat timestamps, use `getSyncTimestamp()` from
`src/sync/clock.ts` (`performance.timeOrigin + performance.now()`, milliseconds).
Raw `performance.now()` values have different origins in different windows and
must not be compared across windows. Capture `focusedAt` on focus and retain it
between bounds polls; refresh only `aliveAt` on each heartbeat. Use the same clock
when checking heartbeat age. This does not change `worldTime` or event times,
which remain simulation seconds controlled by PRESENT.

---

## 5. 4-Person Team Split & Responsibilities

### Person 1 — Multi-Window & Sync Engineer (`src/sync/`)
* **Branch:** `feat/sync`
* **Milestone 1 tasks:**
  1. Implement `launchAllWindows(levelId)` in `windowManager.ts`:
     * Single-click spawns `PRESENT` (center, `720×480`), `PAST` (left, `340×340`), and `FUTURE` (right, `340×380`) via `window.open(..., 'popup=yes,...')`.
     * Detect if any `window.open()` returns `null` (Chrome popup blocker) and return which windows were blocked so `PopupHelpBanner` can prompt the user to allow popups + retry.
  2. Calculate true viewport screen origin (`viewportX`, `viewportY`) accounting for `outerHeight - innerHeight` title bar offset.
  3. Implement `channel.ts` (`BroadcastChannel` pub/sub):
     * Poll bounds at 60 FPS inside `requestAnimationFrame` and broadcast on change + heartbeat every 500ms.
     * Forward keyboard presses (`WASD` / Arrows / `Space` / `R`) from `PAST` and `FUTURE` to `PRESENT` so controls **never stop working** when the player clicks/drags another window.
  4. Implement `overlap.ts`:
     * `getOverlapRect(a, b)` for rendering glowing overlap outlines.
     * `resolveTimelineAt(desktopX, desktopY, windows)` returning the topmost window (`past` / `present` / `future`) covering that coordinate (by highest `focusedAt`, defaulting to `present`).

### Person 2 — Core Engine & Canvas Developer (`src/engine/`)
* **Branch:** `feat/engine`
* **Milestone 1 tasks:**
  1. Build `timeline.ts` — pure deterministic evaluator `evaluateWorld(level, localT, eventLog)`:
     * **Brittle Bridge:** Solid if `localT < touchedAt + crumbleDelay`; crumbles immediately after (automatically gives `PAST` a 2-second grace window!).
     * **Charge Lever & Gate:** Gate opens smoothly from `pulledAt` to `pulledAt + chargeDuration` (automatically already open in `FUTURE` 4 seconds early!).
     * **Turret Laser:** Cycles periodically; returns `warning` state 2.0s before `firing` state.
  2. Build `physics.ts` (runs inside `PRESENT.exe` at fixed 60 Hz timestep):
     * Standard AABB platformer movement + coyote time (100ms) for snappy jumping.
     * **Overlap-Aware Collision:** For every point/entity Echo touches, ask `overlap.ts` which timeline owns that desktop pixel, then query `timeline.ts` at `worldTime + TIMELINE_OFFSET_SEC[owner]`.
     * Record `BRIDGE_TOUCHED` / `LEVER_PULLED` into `eventLog`, handle spike/laser death (instant respawn + reset `eventLog`), and detect `SYNC CORE` win.
  3. Build `renderer.ts`:
     * Translates canvas by `worldAnchor - myWindow.viewportOrigin` so **all 3 windows share exact desktop pixel alignment** (making opaque Chrome windows look like magic see-through time lenses!).
     * Distinct color palettes: **Amber (`PAST -2.0s`)**, **Cyan/White (`PRESENT 0.0s`)**, **Neon Violet (`FUTURE +4.0s`)**.
     * Visual clarity cues: live **`CRUMBLE IN 1.8s`** bar above Past bridges, **`CHARGING 45%`** / **`OPEN (+4.0s)`** gate badge, dashed laser warning telegraph, and Echo rendered in whichever window covers Echo's coordinates.

### Person 3 — Level Designer & Interactive Tutorial Lead (`src/levels/`)
* **Branch:** `feat/levels`
* **Milestone 1 tasks:**
  1. Design and tune **`level1.ts` ("Broken Bridge")**:
     * Left spawn ledge → brittle bridge (`crumbleDelay: 0.35s`) over spike pit → right ledge with red lever (`chargeDuration: 2.0s`) → ceiling turret laser → security gate → `SYNC CORE` portal.
     * Tune distances so crossing the Past bridge takes ~1.4s (exciting inside the 2.0s window, never unfair).
  2. Implement the **6 reactive tutorial triggers** in `level1.ts` (see Section 7 below) so Level 1 teaches the entire game without needing an external manual.
  3. Playtest edge cases (e.g., player dies before pulling lever → tutorial resets cleanly to the right step).
* **Milestone 2 tasks:** Author `level2.ts` ("Laser Weave"), `level3.ts` ("Three of One"), and `level4.ts` ("Timeline Sandwich") by adding configs + registering them in `src/levels/index.ts`.

### Person 4 — Story Video, React UI Shell & AWS Deploy (`src/components/`, `public/media/`)
* **Branch:** `feat/ui-story`
* **Milestone 1 tasks:**
  1. Produce **`public/media/intro_story.mp4`** (25-second background story cutscene — see storyboard in Section 6).
  2. Build `StoryIntroModal.tsx`: plays automatically on first visit to Launch Hub with `[SKIP INTRO]` and `[REPLAY STORY]` controls.
  3. Build `LaunchHub.tsx` + `PopupHelpBanner.tsx`:
     * Sleek dark cyber title screen + **"LAUNCH ALL 3 WINDOWS"** primary CTA button.
     * If `launchAllWindows()` detects blocked popups, displays a clear 1-step Chrome instruction (*"Click the blocked-popup icon in your address bar → Always allow → Launch Again"*) plus fallback individual window buttons.
  4. Build `GameViewport.tsx`, `TutorialOverlay.tsx`, and `LevelCompleteModal.tsx`:
     * Displays giant glowing **`PAST.exe -2.0s` / `PRESENT.exe 0.0s` / `FUTURE.exe +4.0s`** header strip inside each window + a `"Re-open Missing Window"` button in `PRESENT` if a player accidentally closes one.
* **Final Step:** Set up **AWS Amplify** deployment once Milestones 1–3 are done.

---

## 6. Background Story Intro Video Storyboard (`public/media/intro_story.mp4`)

Keep it crisp (**25 seconds, `1280×720`, `< 5 MB`**) so judges stay hooked:

| Time | Visual | On-Screen Text / Voiceover |
| :--- | :--- | :--- |
| **0:00 – 0:06** | Dark cyber grid booting up; glowing clock ticking `2099 // CHRONOS KERNEL: OK`. | *"Year 2099. Reality runs inside a single synchronized browser engine."* |
| **0:06 – 0:13** | Glitch shatter! Viewport splits into 3 drifting colored frames (`PAST -2.0s`, `PRESENT 0.0s`, `FUTURE +4.0s`). Echo is stranded inside `PRESENT`. | *"A Clock-Skew Bug fractured time into three out-of-sync windows. Echo is trapped in the Present."* |
| **0:13 – 0:21** | Short animated gameplay preview: cursor drags amber `PAST.exe` over a spike pit and Echo sprints across before it crumbles. | *"Echo can’t fix time from inside. Only YOU can drag the windows across your desktop to overlap timelines."* |
| **0:21 – 0:25** | Glowing logo lockup + synth swell. | **`CHRONOFRAME`** — *"Embrace the desync."* |

---

## 7. Level 1 Interactive Tutorial Flow (`level1.ts`)

Level 1 teaches every mechanic reactively via `TutorialOverlay.tsx` at the bottom of `PRESENT.exe`:

| Step | Trigger | On-Screen Instruction | Mechanic Taught |
| :--- | :--- | :--- | :--- |
| **1** | `START` | `"Move Echo right with A / D (or ← / →) and cross the bridge."` | Controls (work regardless of focused window). |
| **2** | `BRIDGE_CRUMBLED` | `"The bridge broke! Drag the amber PAST.exe (-2.0s) window over the spike pit."` | Dragging browser windows + timeline overlap. |
| **3** | `PAST_OVER_PIT` | `"Sprint across now! The crumble catches up to the Past in 2.0 seconds!"` | Real `-2.0s` time pressure & countdown. |
| **4** | `CROSSED_PIT` | `"Great! Now walk onto the red lever to charge the locked gate (takes 2.0s)."` | Cause-and-effect trigger. |
| **5** | `LEVER_PULLED` | `"Don't wait! Drag violet FUTURE.exe (+4.0s) over the gate—it's already open there! Watch the dashed laser warning."` | Harvesting `+4.0s` future state + dodging telegraphs. |
| **6** | `LEVEL_COMPLETE` | `"LEVEL 01 SYNCED! Ready for Level 02 →"` | Completion & progression loop. |

---

## 8. Milestones & Git Workflow

### Branching Rules (Zero Merge Conflicts)
* Create 4 branches from `main` right after Phase 0: `feat/sync`, `feat/engine`, `feat/levels`, `feat/ui-story`.
* Only edit files inside your owned folder; never change `src/shared/types.ts` or `src/shared/protocol.ts` without notifying the other 3 teammates.

### Phased Roadmap

1. **Phase 0 — Repo Setup & Contract Lock *(30 mins, All 4)***
   * Init Vite + React + TS + Tailwind repo on GitHub.
   * Commit `src/shared/types.ts` and `src/shared/protocol.ts` to `main`.
2. **Milestone 1 — Playable Level 1 + Story Video + Tutorial *(First Major Goal)***
   * Merge `feat/sync` + `feat/engine` + `feat/levels` + `feat/ui-story` into `main`.
   * **Exit Criteria:** Open Launch Hub → watch/skip Intro Story Video → click **"Launch All 3 Windows"** → play & beat Level 1 following the interactive tutorial prompts on Chrome (test on both macOS and Windows).
3. **Milestone 2 — Expand with Levels 2–4**
   * Add `movingPlatforms` support in `engine/` (`[P2]`) and ship `level2.ts`, `level3.ts`, `level4.ts` (`[P3]`), plus Level Select UI (`[P4]`).
4. **Milestone 3 — Juice, Audio & Pitch Backup**
   * Add Web Audio SFX (`sound.ts`), respawn/crumble particles, per-level best time in `localStorage`, and record a 60s backup demo video.
5. **Milestone 4 — Deploy to AWS *(Very Last Step)***
   * Verify `npm run build` and `npm run preview` locally.
   * Connect GitHub repo to **AWS Amplify Hosting** (`npm run build`, publish `dist/`).
   * Smoke-test the live `https://*.amplifyapp.com` URL in Chrome (confirm `intro_story.mp4`, one-click Launch All 3 Windows + popup prompt, and `BroadcastChannel` sync all work end-to-end).
