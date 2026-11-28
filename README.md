# CHRONOFRAME

> **Hackathon Theme:** *Out of Sync* — Embrace the desync.

A multi-window browser puzzle-platformer where **Echo** is trapped in **`PRESENT.exe (0.0s)`**, and you—the Operator outside the glass—physically drag **`PAST.exe (-2.0s)`** and **`FUTURE.exe (+4.0s)`** across your desktop to overlap timelines and stitch reality back together.

![CHRONOFRAME Level 1 Animated Demo](./docs/assets/chronoframe_demo.gif)

---

## Visual Overview

| Concept Mockup | Level 1: Bridging with PAST (`-2.0s`) | Level 1: Bypassing with FUTURE (`+4.0s`) |
| :---: | :---: | :---: |
| ![Concept Mockup](./docs/assets/concept_mockup.jpg) | ![Step 2 Past Bridge](./docs/assets/level1_step2_past.jpg) | ![Step 3 Future Gate](./docs/assets/level1_step3_future.jpg) |

---

## Documentation & Team Plan

See **[PLAN.md](./PLAN.md)** for the full architecture, locked TypeScript / `BroadcastChannel` contracts, 4-person work split, intro story video storyboard, Level 1 interactive tutorial flow, and AWS Amplify deployment steps.

### 4-Person Ownership Map
- **Person 1 (`feat/sync`)** — `src/sync/` (3-window launcher, `screenX/Y` bounds, `BroadcastChannel`, overlap & Z-order)
- **Person 2 (`feat/engine`)** — `src/engine/` (pure `-2.0s` / `+4.0s` timeline evaluator, overlap-aware physics, Canvas renderer, SFX)
- **Person 3 (`feat/levels`)** — `src/levels/` (`level1.ts` + 6 interactive tutorial triggers, plus Levels 2–4)
- **Person 4 (`feat/ui-story`)** — `src/components/`, `public/media/` (25s Intro Story Video, Launch Hub, HUD, AWS Amplify deploy)

---

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL in **Google Chrome** to view the Launch Hub (`/`), or test individual viewports directly:
- `/?mode=present` — `PRESENT.exe (0.0s)`
- `/?mode=past` — `PAST.exe (-2.0s)`
- `/?mode=future` — `FUTURE.exe (+4.0s)`
