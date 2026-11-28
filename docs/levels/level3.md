# Level 03: Quantum Strike (working title)

**Teaches:** FUTURE = prediction. Use the forecast to choose *when* and *where* to move.
**Status:** Idea. Needs engine + UI work.

## Settings

| Window | Time offset | Available for | Cooldown | Size | Needed? |
|---|---|---|---|---|---|
| PRESENT | 0.0s | infinite | – | 720×480 | always |
| PAST | −2.0s | infinite | – | 340×340 | yes (restore the bombed bridge) |
| FUTURE | **+2.5s** | **3s** | **6s** (9s cycle) | 340×380 | yes (forecast) |

**Key timings**
- Missiles are visible in PRESENT only **0.2s** before impact, too late to react.
  FUTURE +2.5s shows each strike 2.5s early, which is ~360px of running room at 145 px/s.
- Strike pattern loops every **6s**. A 3s peek shows half of it. Because the FUTURE cycle is 9s
  (not a multiple of 6), the next peek shows **the other half**, so two peeks reveal the full pattern.
  That makes memorising part of the puzzle.
- Blast: ~40px radius, lethal for 0.3s.
- Bombed bridge: 200px. A missile destroys it at a fixed time; PAST −2.0s keeps it for 2s after the
  hit, and crossing takes ~1.4s.
- No-forecast version (easier): FUTURE available for **infinite**, no cooldown.

**Concept demo:** [media/level3_concept.mp4](media/level3_concept.mp4) (GIF: [media/level3_concept.gif](media/level3_concept.gif))

**Important (found while making the demo):** a window makes its area *real* at the shifted time, so
strikes inside the FUTURE window are **lethal 2.5s early**. Place FUTURE over the floor *ahead* of Echo
and keep Echo out of it while it's active. When FUTURE is dark (cooldown) it has no effect, so Echo can
walk through that area again.

## Concept (P3)

"Quantum missiles" you can only see coming through the FUTURE window. FUTURE is used to predict
when and where they land.

## Making it fit "pure time-shift" (team decision, PR #14)

The team removed FUTURE-only objects, so the missiles should exist in every timeline, but **be
practically invisible until impact**: a missile appears 0.2s before it hits, far too late to react in
PRESENT. FUTURE shows the same strike early (by its offset, 2.5s here), so the impact zone, flash and crater are visible in time
to dodge. Nothing exists only in FUTURE; FUTURE is simply the only window early enough to be useful.

Possible schedule: each missile has a `target` rect, a `period` and a `phaseOffset` (like lasers),
or it fires from a lever/trigger event (causal: FUTURE can't show it until the trigger happens).

## Limited forecast (P3 idea)

The FUTURE window only works for a short burst, e.g. 3s on and 6s cooldown, then goes dark.
The player gets a glimpse (where and when the strike lands) and has to remember it.

- Turns FUTURE into a resource: spend the forecast at the right moment.
- Pairs well with a missile pattern that's long but fixed: peek once, memorise, run.
- **Who builds it:** window on/off state is UI (P4) plus sync (P1, broadcast the cooldown). The rule
  "FUTURE has no effect while dark" is physics (P2).

## Level sketch

1. A long open floor with no cover. Missiles hit random-looking spots on a fixed pattern.
2. FUTURE over the floor ahead shows craters 2.5s early, so you walk the gaps.
3. Midway: a brittle bridge that a missile *will* destroy. Combo: PAST restores it after the strike.
4. Limited-forecast version: the window only lights up for 3s per 9s cycle (see Settings).

## Engine/UI needs

| Need | Owner |
|---|---|
| Missile/strike entity (target rect, timing, lethal on impact, crater effect) | P2 |
| Very late visual telegraph in PRESENT, full strike visible early via FUTURE | P2 (renderer) |
| FUTURE window cooldown (on/off timer, dark state, sync to other windows) | P4 + P1 |

## Open questions

- Do missiles destroy terrain (bridges), or only kill Echo?
- Is the cooldown per level (difficulty setting) or global?
