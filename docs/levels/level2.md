# Level 02: Missed Ride (working title)

**Teaches:** PAST = "what just was". You board something that has already left.
**Status:** Idea. Needs engine work (see below).

## Settings

| Window | Time offset | Available for | Cooldown | Size | Needed? |
|---|---|---|---|---|---|
| PRESENT | 0.0s | infinite | – | 720×480 | always |
| PAST | **−3.0s** | infinite | – | **260×260** | yes (the whole level) |
| FUTURE | +2.0s | infinite | – | 340×380 | no (optional: preview where the ride ends) |

**Key timings**
- Ride departs **0.5s after Echo (re)spawns**. In PAST it stays docked until **3.5s** after respawn.
  That covers walking ~150px to the dock (~1.0s) plus dragging PAST into place (~1.5–2s).
  −2.0s would be too tight for a first-time player.
- Ride: 90×16px, speed **70 px/s**, travels **320px** (~4.6s). Slow enough to follow with a mouse drag.
- Pit under the route: 360px wide. Echo's max jump is ~80px across / ~53px up, so it can't be jumped.
- PAST window is small (260px) on purpose: it can't cover the whole route, so it **must** be dragged
  along with the ride.

**Concept demo:** [media/level2_concept.mp4](media/level2_concept.mp4) (GIF: [media/level2_concept.gif](media/level2_concept.gif))

## Concept (P3)

A platform starts moving right **the instant the level starts**, so Echo can never reach it in PRESENT.
Drag PAST over it: in PAST the platform is still at the dock for a few seconds (the PAST offset,
3s here), so Echo can jump on.

## How it plays out

1. Spawn. The ride leaves immediately and you watch it go. There's a pit too wide to jump.
2. Drag PAST over the dock. The ghost of the ride is still there; jump on.
3. **Ride the ghost:** the ride in PAST also moves right, just 3s behind the real one. Echo is standing
   on something that only exists inside the PAST window, so **the player has to drag PAST along with
   the ride**. If the window falls behind, the ride leaves the window and Echo drops into the pit.
4. Hop off on the far side.

Step 3 is the interesting part. Echo needs **no keyboard input** while you drag (just stand still), which
gets around the "can I steer and drag at once?" problem. The skill is a smooth, well-timed drag.

## Variations / escalation

- A spike ceiling or laser along the route: drag PAST *ahead* to shift the laser too (collateral), or keep
  it tight around Echo.
- Two rides: board ride A via PAST, then switch to ride B, which has to be shifted with FUTURE.
- A narrow PAST window (e.g. 220px) for a harder version.

## Engine needs (P2), today's engine can't do this

| Need | Why |
|---|---|
| **Moving platforms shifted by windows** | Physics only uses PRESENT positions for movers right now |
| **Echo carried by a mover** | Echo slides off a moving platform today |
| **One-way "departing" mover** (start, end, speed, departure time) | Current movers loop back and forth forever |
| ~~Departure tied to (re)spawn~~ ✅ solved by PR #19 | The world clock now resets to 0 when Echo respawns, so a ride that leaves at t=0.5 leaves again after every death |

If those are too much: a fallback that works with the current looping movers is a slow loop
(`period ≈ 12s`) whose dock moment is too short to reach in PRESENT. That still needs windows to shift
movers and Echo to be carried.

## Open questions

- Can Echo jump onto the ride while you're still finishing the drag? See README, "Open questions".
- What happens when the ride reaches the far end in PAST but the window is still on it? (It stops? Loops?)
