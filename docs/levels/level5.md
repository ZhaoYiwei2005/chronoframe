# Level 05: Balloon Lift (working title)

**Teaches:** everything together. PAST holds a state for 10s, FUTURE skips 2s, and both windows are in use at once.
**Status:** Design, from the team sketch. Needs several engine features (see the end).

**Concept demo:** [media/level5_concept.mp4](media/level5_concept.mp4) (GIF: [media/level5_concept.gif](media/level5_concept.gif)),
29s, made with `media/make_level5_demo.py`. Echo's moves and every timer are simulated, so the numbers below are checked.
**The 10s hold on plate D is fast-forwarded in the demo** ("10 s later" card).

## Settings

| Window | Offset | Available | Size | Used for |
|---|---|---|---|---|
| PRESENT | 0.0s | infinite | 720×700 (tall: all three floors) | – |
| PAST | **−10.0s** | infinite | **200×150** | holding the box on D (keeps gate F open); keeping A at 4 for the exit |
| FUTURE | **+2.0s** | infinite | **240×140** | A's copy on floor 1; the box reaching E early; previewing lasers H |

- Windows are small, so PAST can cover D without E, and FUTURE can cover E without D. **Needs the max lens size** (README).
- FUTURE can't be cursed here: floor 1 needs Echo standing on A's FUTURE copy.

## Rules this level adds

- **Pressure plates** (D, E) are pressed while the balloon box sits on them. Only the box counts: Echo has no copy in
  PAST or FUTURE, objects do.
- **A plate counts in whichever window covers it.** PAST over D: gate F reads D as it was 10s ago. FUTURE over E: laser I
  reads E as it will be in 2s.
- **Balloon box (G):** the interact key picks it up and drops it. Standing on it holds it down; step off and it floats from
  D up to E in 4s, then stays there pressing E.
- **Time-locked (lock icon; windows don't change them):** ladder 5 and gate C. Otherwise PAST could show the ladder again
  10–15s after B, or reopen C after switch 9 and skip the whole return trip.
- **Colour match:** each trigger shares a colour with what it controls. B + ladder 5 orange, D + gate F green,
  E + laser I blue, switch 9 + portal 12 / lasers H / gate C gold.
- **SAVE** on floor 2 next to C. Dying after it resets floors 2–3 (box back at 6, plates, F, I, H, switch 9 undone;
  A stays at 4). Spikes left of F let a player stuck on floor 3 reset.

## Side view (numbers = sketch)

```
          I   H: 5 laser bays              (switch 9 in the exit bay)
 3F  ^^^ F ┃ ┆ 1 ┆ 2 ┆ 3 ┆ 4 ┆ 5:⑨ ┆
     ════╗══════[E⑧]═══════════════════════════════
         ║ ladder         🎈 box G
 2F  ═ ⁞ ╩═══⑩[D⑦]═════[box ⑥]═══ C ═══ SAVE
       ⁞ gap        B②              ║ ladder 5 (appears 5s)
 1F  ⑪███  [A①] → ③ → [A④]           ║████  portal ⑫
             ^^^^^^ spikes ^^^^^^
```

## Walkthrough

**Floor 1: A and the ladder (FUTURE)**
1. Spawn on 11. Put FUTURE over the pit. Jump onto A (1), then jump into switch B (2) from below.
2. B starts A across the pit (155px at 32 px/s, 4.8s) and makes ladder 5 appear for 5s.
3. Riding A in PRESENT, you reach the ladder after it has crumbled. Step onto A's FUTURE copy (3), 64px (2s) ahead,
   ride it to 4, jump to the ladder and climb. Demo: up with 0.6s to spare.

**Floor 2: the balloon box (PAST)**
4. SAVE. Pick up the box at 6, drop it on plate D (7) and stand on it for **at least 10s**. Keep PAST off D while
   you do this: Echo would be standing on PAST's copy of the box, which isn't there yet.
5. Put PAST over D (only the bottom of the shaft, not E) and FUTURE over E and the tops of the lasers.
6. Step off. The box floats up and D is empty in PRESENT, but PAST still shows the box on D for 10s, so **F stays
   open for 10s**. Climb through F.

**Floor 3: laser I and lasers H (FUTURE)**
7. FUTURE sees the box reach E (8) after 2s instead of 4s, so laser I turns off 2s early and lasers H start.
8. Step past laser I, then raise FUTURE above Echo's head. Laser I may come back on behind you until the box really
   reaches E at 4s. Lasers H: enter while bays 1–4 are off (2.0s), hold 1 (0.8s, one of bays 2–4 safe), move (0.8s),
   hold 2 (0.8s), then the exit bay opens at 4.4s. FUTURE shows each safe bay before it fires. Safe bays are random
   on every attempt.
9. Switch 9 in the exit bay: opens portal 12, turns lasers H off, shuts gate C and sends A back to 1 (80 px/s, about 2s).

**Return and exit (PAST)**
10. Run back and drop through F before PAST's 10s run out. PAST still shows the box at D (point 10). Demo: through
    F at 9.1s, 0.9s spare.
11. Drop through the gap in floor 2 down to 11. PRESENT's A is already back at 1.
12. Move PAST over 4: A was still there 10s ago (until 10s after switch 9). Jump 11 → A at 1 (PRESENT) → A at 4 (PAST)
    → right block → portal 12.

## Timings (checked in the demo)

| Part | Numbers | Without windows | With windows |
|---|---|---|---|
| A + ladder 5 | A 32 px/s; ladder lasts 5s | can jump off A at 4.7s: ladder gone | up 4.4s after B ✅ |
| Box on D | hold ≥ 10s | – | 11.4s |
| Box D → E, laser I | 4s | laser I off at 4s | 2s (FUTURE) |
| Lasers H | exit opens 4.4s after laser I | – | switch 9 at 7.1s |
| Gate F | open 10s after stepping off (PAST over D) | shuts at once | through at 9.1s ✅ (without FUTURE: ~11.1s ❌) |
| A for the exit | PAST copy stays at 4 until switch 9 + 10s | can't reach 12 | portal at 14.4s (copy leaves at 17.1s) ✅ |

## Engine needs

| Feature | Status | Owner |
|---|---|---|
| Moving platform started by a trigger (B) and sent back (9) | 🔧 small (one-way exists, with a fixed start time) | P2 |
| Jump switch (B: Echo's head hits it) | 🔧 small | P2 |
| Ladders, including one that appears and crumbles | 🔧 new | P2 |
| Pressure plates pressed by objects, read through the window that covers them | 🔧 new | P2 + P1 |
| Carryable balloon box (pick up, drop, held by standing on it, floats up), with copies in PAST/FUTURE | 🔧 new | P2 |
| Hatches linked to a plate (F) or switch (C); laser linked to a plate (I) | 🔧 small | P2 |
| Laser bays started by an event (H starts when I turns off) | 🔧 small (Five Beams starts at level start) | P2 |
| Time-locked objects (lock icon) | 🔧 small | P2 |
| Checkpoint with partial reset (SAVE) | 🔧 new | P2 + P4 |
| Max lens size | 🔧 small | P1 + P2 |

## Open questions

1. Interact key: the sketch says F, which is also gate F's name. Use E instead?
2. Box dropped anywhere except D: float away and reappear at 6 after a few seconds?
3. Laser I comes back on behind Echo when FUTURE leaves E. Fine, or should I stay off once E has been pressed?
4. Echo inside FUTURE over the bays plays lasers H 2s ahead (no preview, but 2s faster). Allow it?
5. 720×700 fits most laptops. Shrink for small screens?
