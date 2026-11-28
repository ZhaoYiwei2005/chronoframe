# Level 04: Timeline Sandwich (working title, from PLAN.md)

**Teaches:** Using both windows together, and reusing them mid-run.
**Status:** Idea. Can be built mostly with today's engine (lasers, bridges, levers/gates).

## Settings

| Window | Time offset | Available for | Cooldown | Size | Needed? |
|---|---|---|---|---|---|
| PRESENT | 0.0s | infinite | – | 720×480 | always |
| PAST | −2.0s | infinite | – | **280×280** | yes |
| FUTURE | **+3.0s** | infinite | – | **280×280** | yes |

**Why these numbers**
- **Unequal offsets (−2 / +3)** give shifts of −2, +3, and a **5s** gap when PAST and FUTURE cover
  different things. That lets the laser weave have exactly one answer.
- **Small windows (280px)** with lasers ≥300px apart, so no window can cover two lasers at once.
- Availability stays infinite. The difficulty comes from reusing windows, not from time limits.

**Key timings**
- Closing door: lever → gate is 300px (~2.1s walk). `chargeDuration 0.5`, `stayOpenDuration 1.0`,
  so in PRESENT the door is open 0.5–1.5s after the pull and Echo arrives at 2.1s: shut.
  With PAST −2.0s it's open until 3.5s, leaving ~1.4s slack.
- Laser weave: three lasers, `period 10s`, `fireDuration 8s` (off 2s). Off-windows in PRESENT:
  A 0–2s, B 2–4s, C 5–7s.
  - PAST on A → A off 2–4s. FUTURE on C → C off 2–4s. B is already off 2–4s → **all three line up** ✅
  - Every other combination checked fails (e.g. FUTURE-A + PAST-C lines up A and C at 7–9s, but B blocks).
- Long fuse: final gate `chargeDuration 4.0`. FUTURE +3.0s opens it 1.0s after the pull.

## Concept

Every section needs PAST *and* FUTURE, and the same window has to move between sections. Brings
together restore (L1), riding (L2) and prediction (L3).

## Sketch, mostly current engine

1. **Closing door (PAST = prolong).** A lever opens a gate with `chargeDuration 0.5`,
   `stayOpenDuration 1.0`, too short to reach. PAST over the gate keeps it open 2s longer.
2. **Laser weave (mismatch, one answer).** Three lasers whose off-windows only line up with
   PAST on A **and** FUTURE on C (a 5s gap). B sits between them, so a careless window also shifts B.
3. **Window reuse.** The PAST window from step 1 is needed again for step 2, so the player must move
   it in the right order.
4. **Long fuse (FUTURE = skip).** The final gate has `chargeDuration 4.0`. FUTURE (+3s) cuts that to 1s,
   and a laser cycle forces you to go within 3s.

## Tuning notes

- Pick laser phases so only one window arrangement works. Check every combination of
  {none, PAST, FUTURE} on each laser.
- Window sizes: PAST and FUTURE should each be too small to cover two puzzle elements at once.

## Open questions

- Too much for one level? Could split into 4a/4b.
