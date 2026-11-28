# Level 01: Broken Bridge

**Teaches:** PAST = restore. FUTURE = time-shift mismatch on lasers.
**Status:** Playable on `main` (as of PR #17).

## Settings

| Window | Time offset | Available for | Cooldown | Size | Needed? |
|---|---|---|---|---|---|
| PRESENT | 0.0s | infinite | – | 720×480 | always |
| PAST | −2.0s | infinite | – | 340×340 | yes (bridge) |
| FUTURE | +4.0s | infinite | – | 340×380 | yes (lasers) |

**Key timings**
- Bridge: 255px wide, `crumbleDelay 0.3s`. In PAST it holds until **2.3s** after the touch.
  Echo crosses in ~**1.76s** (145 px/s), so slack is only ~0.5s.
  → If playtests feel unfair, set PAST to **−2.5s** (slack ~1.0s) rather than narrowing the bridge
  (it was widened in #17 so two jumps can't skip PAST).
- Lasers: both `period 8.0s`, `fireDuration 6.5s` (off 1.5s per cycle), phases 6.5 / 2.5.
  Their off-windows are **4s apart** in PRESENT, so FUTURE **+4.0s** on the right laser syncs them.
  PAST −2.0s can't, which is why FUTURE is +4 and not +2. (A PAST of −4s would also work.)
- Lasers are 60px apart (x 485 / 545). FUTURE's left edge must land between them, so the
  placement is precise but fair.

## Current layout (`src/levels/level1.ts`)

```
spawn       brittle bridge (255px)          middle     45px     right ledge
[left]=================================[ledge]  gap   [          portal]
 0–150         150–405 over spikes        405–495  495–540   540–720
                                       laser-1 x485   laser-2 x545
```

## Flow / tutorial

| # | Trigger | Prompt (short) |
|---|---|---|
| 1 | START | Move right, cross the bridge |
| 2 | BRIDGE_CRUMBLED | Drag PAST over the pit |
| 3 | PAST_OVER_PIT | Sprint! 2s before PAST catches up |
| 4 | CROSSED_PIT | Lasers are 4s out of phase; FUTURE (+4.0s) over the right laser |
| 5 | FUTURE_OVER_GATE | Lasers synced, jump the gap when both are off |
| 6 | LEVEL_COMPLETE | Synced! |

## Notes / to check

- `FUTURE_OVER_GATE` now means "lasers synced" though there's no gate. Check with P2 what fires it.
- Step 3 fires on *partial* PAST cover of the bridge. Echo can still fall through the uncovered part.
- If the PAST offset changes, the tutorial text ("-2.0s", "2.0 seconds") must change with it.
