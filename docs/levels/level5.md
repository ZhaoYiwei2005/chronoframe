# Level 05: Balloons!

**Teaches:** everything together. PAST holds a state for 15s, FUTURE skips 2s, and both windows are in use at once.
**Status:** Playable (`src/levels/level5.ts`), from the team sketch. `tests/level5.test.ts` plays it through in the real
engine, and checks that it fails without FUTURE on floor 1 and on floor 3.
**Controls:** move A/D, jump W/↑/Space, **hold ↑ (or W/Space) on a ladder to climb** (step sideways to let go),
**E or F to pick up / drop the box**, R restarts the level.

**Concept demo:** [media/level5_concept.mp4](media/level5_concept.mp4) (GIF: [media/level5_concept.gif](media/level5_concept.gif)),
29s, made with `media/make_level5_demo.py` before the level was built (laser timings differ slightly). The 10s hold on
plate D is fast-forwarded in the demo.

## Settings

| Window | Offset | Available | Size | Used for |
|---|---|---|---|---|
| PRESENT | 0.0s | infinite | 720×700 (tall: all three floors) | – |
| PAST | **−15.0s** | infinite | **200×150** | holding the box on D (keeps gate F open); keeping A at 4 for the exit |
| FUTURE | **+2.0s** | infinite | **240×140** | A's copy on floor 1; the box reaching E early; previewing lasers H |

- Windows are small, so PAST can cover D without E, and FUTURE can cover E without D. Resizing a window bigger is still
  possible (max lens size isn't built yet).
- FUTURE can't be cursed here: floor 1 needs Echo standing on A's FUTURE copy.
- **Why −15s (not −10s):** with switch 9 at the far right of floor 3, the trip alone (laser I 2s + run to the switch
  ~3.2s + run back and drop through F ~3.9s) is about 9s before any lasers, so 10s of PAST was impossible.

## Rules this level adds

- **Pressure plates** (D, E) are pressed while the balloon box sits on them. Only the box counts: Echo has no copy in
  PAST or FUTURE, objects do.
- **A plate counts in whichever window covers it.** PAST over D: gate F reads D as it was 15s ago. FUTURE over E: laser I
  reads E as it will be in 2s.
- **Balloon box (G):** E/F picks it up at 6 and drops it on D (it can only be dropped on D). While Echo is on it or right
  beside it, it stays; **step away sideways and it floats** from D up to E in 4s, then stays there pressing E.
- **Laser I latches off.** Once E has been pressed, in PRESENT or seen through FUTURE, laser I stays off. The box has two
  copies: if FUTURE sees it at E, the PRESENT copy is certain to get there 2s later, so laser I doesn't relight when
  FUTURE moves on to the lasers.
- **Time-locked (lock icon; windows don't change them):** ladder 5 and gate C. Otherwise PAST could show the ladder again
  10–15s after B, or reopen C after switch 9 and skip the whole return trip.
- **Colour match:** each trigger shares a colour with what it controls. B + ladder 5 orange, D + gate F green,
  E + laser I blue, switch 9 + portal 12 / lasers H / gate C gold.
- **SAVE** is a flag on floor 2, just right of hole C. **It only saves when Echo touches the flag** (climbing up isn't
  enough), so after ladder 5 you step right to the flag, then jump back over hole C. Dying after it respawns you at the
  flag and resets floors 2–3 (box back at 6, plates, F, I, H, switch 9 undone; A stays at 4; the clock keeps running).
- **Reset spikes:** left of F on floor 3, and a small strip (24px) **left of D on floor 2**. On the way from the box to the
  ladder you jump over the floor-2 strip; touch either one when stuck to go back to SAVE.

## Side view (numbers = sketch)

```
          I   H: 5 laser bays                 switch 9 at the far right
 3F  ^^^ F ┃ ┆ 1 ┆ 2 ┆ 3 ┆ 4 ┆ 5 ┆                 ⑨
     ════╗══════[E⑧]═══════════════════════════════
         ║ ladder         🎈 box G
 2F  ═ ⁞ ╩═^^═⑩[D⑦]════[box ⑥]═══ C ⚑SAVE
       ⁞ gap        B②              ║ ladder 5 (appears 5s)
 1F  ⑪███  [A①] → ③ → [A④]           ║████  portal ⑫
             ^^^^^^ spikes ^^^^^^
```

## Walkthrough

**Floor 1: A and the ladder (FUTURE)**
1. Spawn on 11. Put FUTURE over the pit. Jump onto A (1), then jump into switch B (2) from below.
2. B starts A across the pit (155px at 32 px/s, 4.8s) and makes ladder 5 appear for 5s.
3. Riding A in PRESENT, you reach the ladder after it has crumbled. Step onto A's FUTURE copy (3), 64px (2s) ahead,
   ride it to 4, jump to the ladder and climb.

**Floor 2: the balloon box (PAST)**
4. Touch the SAVE flag, jump back over hole C. Pick up the box at 6, drop it on plate D (7) and stand on it for
   **at least 15s**. Keep PAST off D while you do this: Echo would be standing on PAST's copy of the box, which isn't
   there yet.
5. Put PAST over D (only the bottom of the shaft, not E) and FUTURE over E and the tops of the lasers.
6. Step off. The box floats up and D is empty in PRESENT, but PAST still shows the box on D for 15s, so **F stays
   open for 15s**. Jump the spikes left of D and climb through F.

**Floor 3: laser I and lasers H (FUTURE)**
7. FUTURE sees the box reach E (8) after 2s instead of 4s, so laser I turns off 2s early and lasers H start.
8. Step past laser I, then raise FUTURE above Echo's head. Lasers H (5 bays, 40px): enter while bays 1–4 are off (2.0s),
   hold 1 (1.0s, one of bays 2–4 safe), move (1.0s), hold 2 (1.0s), then 1.0s to get through the exit bay (after that
   only the exit bay is safe). FUTURE shows each safe bay ("R2 SAFE: SLOT #n") before it fires. Safe bays are random on every
   attempt.
9. Run on to switch 9 at the far right of floor 3: it opens portal 12, turns lasers H off, shuts gate C and sends A back
   to 1 (80 px/s, about 2s).

**Return and exit (PAST)**
10. Run all the way back and drop through F before PAST's 15s run out (an "F OPEN 6.2s (PAST)" timer shows under F). PAST still
    shows the box at D (point 10).
11. Drop through the gap in floor 2 down to 11. PRESENT's A is already back at 1.
12. Move PAST over 4: A was still there 15s ago (until 15s after switch 9). Jump 11 → A at 1 (PRESENT) → A at 4 (PAST)
    → right block → portal 12.

## Timings (scripted player in the real engine, `tests/level5.test.ts`)

| Part | Numbers | Without windows | With windows |
|---|---|---|---|
| A + ladder 5 | A 32 px/s; ladder lasts 5s; climb 260 px/s | reach the block after the ladder crumbles ❌ | up 4.2s after B (0.8s spare) ✅ |
| Box on D | hold ≥ 15s | – | 16.2s |
| Box D → E, laser I | 4s | laser I off at 4s | 2.0s (FUTURE) |
| Lasers H | exit opens 5.0s after laser I; switch 9 at the far right | – | switch 9 at 9.6s |
| Gate F | open 15s after stepping off (PAST over D) | shuts at once | through at 13.4s (1.6s spare) ✅; without FUTURE: stuck on the closed hatch ❌ |
| A for the exit | PAST copy stays at 4 until switch 9 + 15s | can't reach 12 | portal at 18.8s ✅ |

A human will be slower than the script; if it feels too tight, the easiest knobs are the ladder's `lifetimeSec`, the
laser `holdSec` (shorter = more slack) and PAST's `offsetSec` in `level5.ts`. Going much looser makes FUTURE's 2s
skip unnecessary (without it the script is only 0.4s too slow).

## How it's built

| Feature | Where |
|---|---|
| Switches (jump B, floor 9), ladders (appear + crumble), plates, hatches, laser I, balloon box, checkpoint, portal on a switch | new optional fields in `LevelConfig` (`src/shared/types.ts`) |
| Event-sourced state per timeline (box, plates, laser I, A started/returned by switches, laser bank started by E / stopped by 9) | `src/engine/timeline.ts` |
| Plates read through the covering window, hatches, time-locked ladders/gate C/portal | `src/engine/mechanisms.ts` (shared by physics and renderer) |
| Climbing, interact, box support, events, checkpoint respawn, tutorial steps | `src/engine/physics.ts` |
| Drawing (colour match, lock icons, ladder countdown, "F OPEN" timer, E/climb hints) | `src/engine/renderer.ts` |
| E/F interact key (only present while held) | `src/sync/input.ts`, `src/shared/protocol.ts` |

## Open questions

1. Echo inside FUTURE over the bays plays lasers H 2s ahead (no preview, but 2s faster). Allow it?
2. 720×700 fits most laptops. Shrink for small screens?
3. Max lens size: a stretched window can still cover D and E together.
