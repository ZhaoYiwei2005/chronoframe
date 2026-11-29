# Level Design Notes (P3)

Working notes for CHRONOFRAME levels, one file per level. Ideation, not final specs.

| Level | Title | Core idea | Status |
|---|---|---|---|
| 00 | First Steps | Guided tutorial for the PAST window | Playable on `main` (notes to do) |
| [01](level1.md) | Broken Bridge | PAST restores a crumbled bridge; lasers synced by a time shift | Playable on `main` |
| [02](level2.md) | Missed Ride | A platform leaves at spawn; board it via PAST | Playable on `main` |
| 03 | Five Beams | Five laser bays, random safe slot each round; FUTURE previews the next round | Playable on `main` (notes to do) |
| 04 ([notes](level3.md)) | Quantum Strike | Superposed missile pairs; FUTURE observes the next pair | Playable on `main` (notes still filed as level3.md) |
| [05](level5.md) | Balloon Lift | 3-floor finale: FUTURE skips 2s twice, PAST holds a plate for 10s, then keeps platform A in place for the exit | Design (team sketch) |

Level 4 used to be "Timeline Sandwich" ([level4.md](level4.md), parked); the numbers shifted when Five Beams was added.

---

## How the windows work (the model we design against)

A window does not move Echo through time. It is a **lens**: everything in the world area it covers
is shown *and is physically real* at `worldTime + offset`. Echo always lives in PRESENT; every event
(bridge touched, lever pulled, ...) is stamped with PRESENT time.

- **PAST (−k_past): restore / prolong.** It only brings back what changed in the last k_past seconds.
  That limit is where the tension comes from.
- **FUTURE (+k_future): skip the wait / predict.** It shows effects early, but **never invents causes**.
  A caused effect (gate after a lever) only shows if the cause is already in the event log.
  Repeating cycles (lasers, movers) are fixed in advance, so FUTURE can always show them early.
- **Mismatch.** Each window shifts the timing of what it covers. FUTURE alone = k_future shift.
  PAST on A + FUTURE on B = k_past + k_future gap between them. Hazards that never line up in PRESENT
  can be made to.

## Per-level window settings

The offsets, sizes and availability of the windows are **tuned per level**. Each level file has a
**Settings** table:

| Column | Meaning |
|---|---|
| Time offset | How far the window is shifted from PRESENT (k_past / k_future) |
| Available for | How long the window works before going dark (`infinite` = always) |
| Cooldown | How long it stays dark before it works again (`–` if always available) |
| Size | Window inner size in px; the difficulty setting |
| Needed? | Whether the level can be solved without it |

Summary:

| Level | PAST | FUTURE | Limits |
|---|---|---|---|
| 01 | −2.0s, 340×340 | +4.0s, 340×380 | none |
| 02 | −3.0s, 260×260 | +2.0s (optional) | none |
| 03 | not available | +2.5s, 260×260 | FUTURE disappears after observing one pair, 4s cooldown |
| 04 | parked | parked | – |

Concept demo videos for Levels 2–4 (Level 4 parked) are in [media/](media/). They're scripted mockups, not engine footage.
Regenerate them with `media/make_concept_demos.py`, which needs Pillow, imageio, imageio-ffmpeg and numpy.

**Code support needed (team decision):** today these are global. Offsets come from
`TIMELINE_OFFSET_SEC` in `src/shared/types.ts` (currently PAST −2, FUTURE +4) and window sizes from
`WINDOW_SIZES` in `src/sync/windowManager.ts`. There's no availability limit yet. Proposal: an optional
`windows` field on `LevelConfig` (offset, size, availability, cooldown per window) that falls back to the
global defaults. That's a shared-contract change, so it needs P1/P2/P4 sign-off.
- The team's standing decision (PR #14): objects are **pure time-shifts**, behaving the same in every
  timeline, only offset in time. No "exists only in FUTURE" objects.

## Design principles

1. **The window is a brush, not a scalpel.** It shifts everything under it. Put a harmful thing next to
   every helpful thing so where you place it matters.
2. **Windows are limited and reused.** One PAST, one FUTURE. Good levels need the same window in two
   places at different moments.
3. **Uncovered = back to PRESENT.** Dragging a window away while Echo depends on it can kill Echo.
   Moving a window is a commitment.
4. **Window size is the difficulty setting.** Smaller window = more precise placement, less collateral.
5. **Separate "steer" and "drag" moments** until we confirm both work at once (see Open Questions).

## What the engine supports today (`main`, 2026-11-28)

| Thing | Time-shifted by windows? | Notes |
|---|---|---|
| Window offsets / sizes | global only | PAST −2.0s, FUTURE +4.0s; sizes fixed (see above) |
| Static platforms, spikes | n/a | |
| Brittle bridges | ✅ | `crumbleDelay` |
| Levers → gates | ✅ | `chargeDuration`, optional `stayOpenDuration` |
| Lasers | ✅ | `period`, `fireDuration`, `phaseOffset`; 2s dashed warning |
| Moving platforms | ❌ | Moves back and forth on a smooth loop between `x1/y1` and `x2/y2`. **Physics only uses the PRESENT position** and doesn't carry Echo |

## Open questions

- **Can the player steer Echo while dragging a window?** Clicking another window to drag it takes
  focus away from the current one, and since PR #13 that **clears held keys**. Holding D, then grabbing
  PAST probably stops Echo. Whether the newly focused window picks up the still-held key depends on the
  OS (macOS often needs a re-press). *Test:* hold D in PRESENT, grab PAST by its title bar. Does Echo keep
  walking? Does re-pressing D during the drag work?
  - Possible fix (P1 / sync): when focus moves from one game window to another, hand the held keys over
    instead of clearing them. Only clear when focus leaves all game windows.
  - Design fallback: mechanics where Echo doesn't need input while you drag (see Level 2, "ride the ghost").
- Should overlapping PAST and FUTURE mean something (cancel back to PRESENT, or freeze objects) instead of
  top window wins?
- Per-level window settings (see above): agree the `LevelConfig.windows` shape with the team.
  For a mismatch puzzle to have one answer, PAST's shift must be at least as long as the gap you need
  (see Level 4).

## Ideas backlog (not assigned to a level yet)

- **Echo's afterimage.** PAST shows Echo where it was 2s ago, and that ghost can hold a pressure plate,
  giving you a second body. Strong "aha" but big engine work.
- **Pressure-plate door + PAST.** The door is open while Echo stands on the plate. With PAST over the door
  it stays open 2s after Echo steps off. Nearly works today using lever/gate timing.
- **Extending bridge.** A lever starts a bridge growing across a pit; FUTURE shows it finished. The
  opposite of the crumbling bridge.
- **Blinking platforms.** Platforms flicker on and off in turn, never a full path in PRESENT. Shift one
  to line them up.
- **Temporal battery.** PAST/FUTURE share one energy bar that drains while a window covers an active
  object. Makes when to use a window a resource decision.
- **Causality visuals.** In FUTURE, effects whose cause hasn't happened look dormant ("awaiting cause").
  In PAST, a 2s fading ring shows how long a just-changed thing can still be saved.
