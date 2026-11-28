# Level 04: Timeline Sandwich (working title, from PLAN.md)

> **⏸ Parked: redundant with Level 1.** Level 1's laser sync already teaches the mismatch idea, so this
> level is on hold and the Level 4 slot is open. The notes below are kept for reference (the timing
> analysis may still help tune Level 1).

**Teaches:** Using both windows together, and reusing them mid-run.
**Status:** Parked.

## Settings

| Window | Time offset | Available for | Cooldown | Size | Needed? |
|---|---|---|---|---|---|
| PRESENT | 0.0s | infinite | – | 720×480 | always |
| PAST | **−2.5s** | infinite | – | **200×300** (narrow) | yes |
| FUTURE | **+2.5s** | infinite | – | **200×300** (narrow) | yes |

**Concept demo:** [media/level4_concept.mp4](media/level4_concept.mp4) (GIF: [media/level4_concept.gif](media/level4_concept.gif))

**Why these numbers** (revised after making the demo)
- **Echo has to get past all three lasers while they're all off.** At 145 px/s, a 2s gap is only ~290px
  of running, so the lasers can't be 300px apart. They're now **140px apart** (x 200 / 340 / 480).
- With lasers that close, the windows have to be **narrow (200px)** so each can cover one laser without
  touching the next. There's about 60px of placement margin.
- **Exactly one solution needs PAST's shift ≥ the length of the gap.** A brute-force search over offsets,
  gap lengths and phases found one clean setup: offsets **−2.5 / +2.5** with **2.5s gaps** in turn.
  (The earlier −2 / +3 version also let FUTURE alone open a 1s gap.)
- Availability stays infinite. The difficulty comes from reusing windows, not from time limits.

**Key timings**
- Closing door: lever → gate is 300px (~2.1s walk). `chargeDuration 0.5`, `stayOpenDuration 1.0`,
  so in PRESENT the door is open 0.5–1.5s after the pull and Echo arrives at 2.1s: shut.
  With PAST −2.5s it's open until 4.0s, leaving ~1.9s slack.
- Laser weave: three lasers, `period 10s`, `fireDuration 7.5s` (off 2.5s). Off-windows in PRESENT,
  one after another: **A 0–2.5s, B 2.5–5s, C 5–7.5s**, never overlapping.
  - PAST on A → A off 2.5–5s (later). FUTURE on C → C off 2.5–5s (earlier). B is already off then →
    **all three off for 2.5s** ✅ Crossing A → C takes ~2.1s.
  - Every other arrangement checked by script: none opens any gap.
- Long fuse: final gate `chargeDuration 4.0`. FUTURE +2.5s opens it 1.5s after the pull.

## Concept

Every section needs PAST *and* FUTURE, and the same window has to move between sections. Brings
together restore (L1), riding (L2) and prediction (L3).

## Sketch, mostly current engine

1. **Closing door (PAST = prolong).** A lever opens a gate with `chargeDuration 0.5`,
   `stayOpenDuration 1.0`, too short to reach. PAST over the gate keeps it open 2s longer.
2. **Laser weave (mismatch, one answer).** Three lasers whose off-windows only line up with
   PAST on A **and** FUTURE on C. B sits between them, so a careless window also shifts B.
3. **Window reuse.** The PAST window from step 1 is needed again for step 2, so the player must move
   it in the right order.
4. **Long fuse (FUTURE = skip).** The final gate has `chargeDuration 4.0`. FUTURE (+2.5s) cuts that to 1.5s,
   and a laser cycle forces you to go within 3s.

## Tuning notes

- Pick laser phases so only one window arrangement works. Check every combination of
  {none, PAST, FUTURE} on each laser.
- Window sizes: PAST and FUTURE should each be too narrow to cover two lasers at once.
- Rule of thumb: laser span + Echo width (26px) must fit in (gap length × 145 px/s).

## Open questions

- Too much for one level? Could split into 4a/4b.
