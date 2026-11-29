# Level 03: Quantum Strike (working title)

**Teaches:** FUTURE = observation. Looking at the future *fixes* it, and you have to remember what you saw.
**Status:** Idea (quantum redesign; replaces the sensor + gates version). Needs engine + UI work.

**Concept demo:** [media/level3_concept.mp4](media/level3_concept.mp4) (GIF: [media/level3_concept.gif](media/level3_concept.gif))

## Settings

| Window | Time offset | Available for | Cooldown | Size | Needed? |
|---|---|---|---|---|---|
| PRESENT | 0.0s | infinite | – | 720×480 | always |
| PAST | – | **not available** in this level | – | – | no |
| FUTURE | **+2.5s** | until it has **observed one pair** (~0.9s after the pair appears in its frame), then disappears | **4.0s** | **260×260** (covers one zone at a time) | yes, once per zone |

**Key timings**

| | Zone 1: height pairs | Zone 2: spot pairs |
|---|---|---|
| A pair every | 2.6s | 2.6s (out of step with zone 1) |
| Pair danger lasts | ~0.8s (skimmers cross 260px at 320 px/s) | 1.6s (strike column) |
| Zone size | 260px (~1.8s for Echo to cross) | two spots, 80px each |
| Why you can't sneak through | A new pair every 2.6s, and Echo is in the zone ~1.8s while pairs fly toward it at 320 px/s, so **Echo always meets at least one pair** | Gap between strikes is 1.0s; crossing both spots takes ~1.1s, so **Echo must be inside a spot during a strike** |

- FUTURE +2.5s: the collapse is seen 2.5s before the pair reaches PRESENT, which is enough to get in position.
- Cooldown 4.0s is longer than the 2.6s period, so you **can't observe two pairs in a row**. You get one
  safe crossing window per observation and have to use it.
- FUTURE is small (260px): one zone at a time, so it has to be moved to zone 2 after its cooldown.

## The quantum rules

1. **Missiles come in superposed pairs.** Each pair is *one* missile with two possible versions, drawn
   **blue and see-through**.
2. **Unobserved = both versions are deadly.** A low/high pair can't be dodged (you can't jump *and* stay
   grounded), and a spot pair covers both spots. Unobserved pairs act as **walls**.
3. **Observing collapses the pair.** The next pair to pass **inside the FUTURE frame** collapses:
   **exactly one version becomes real (red)**, the other **vanishes**. Random every time.
4. **FUTURE then disappears** (4s cooldown).
5. **PRESENT still shows the pair as blue and superposed.** It *has* collapsed, so only the real version
   hurts, but nothing on screen tells you which. **You have to remember.**
6. Pairs outside the frame are not observed and stay deadly in both versions.

So each observation opens **one crossing window**: the observed pair is the only one you can get past.

## Layout and flow (as in the demo)

```
spawn     ZONE 1 (low/high pairs ←)   launcher  pad   ZONE 2 [ A | B ]   portal
[ 0–140 ][        140–400          ]    ▣    [400–470][470–550|550–630][ 650 ]
```

1. Pairs fire on a loop from the start. In PRESENT they're blue: both versions deadly.
2. Drag FUTURE over zone 1. The next pair collapses: e.g. **low is real**, high gone. FUTURE disappears.
3. When that pair comes round in PRESENT (still blue), run in, **jump the low one**, and pass straight
   through the "ghost" of the high one. Reach the pad before the next (unobserved) pair.
4. FUTURE is back after 4s. Drag it over zone 2. The next strike collapses: e.g. **A is real**, B gone.
5. When that strike comes: **step into B and wait** out the strike (it still looks blue over B), then go
   to the portal before the next unobserved strike.

Both outcomes are solvable in zone 2: if A is real, get into B before the strike and wait. If B is real,
wait in A, then cross B right after.

## Visual language

| State | Look |
|---|---|
| Superposed (unobserved, or seen in PRESENT) | Both versions **blue, ~50% transparent** |
| Collapsed: real (only inside FUTURE) | **Red**, solid |
| Collapsed: gone (only inside FUTURE) | Blue version **pops and fades** in ~0.3s |
| FUTURE cooling down | Window gone; "FUTURE.exe recharging 3.1s" chip |

## How it fits the window rules

- **Observation is a cause, and it happens first.** The collapse is recorded at the moment FUTURE sees the
  pair (2.5s before it reaches PRESENT), then PRESENT physics uses it. FUTURE never invents anything; it
  *decides* something.
- **Same result in every window.** Each pair's outcome comes from a seed; the observation event stores
  which pair was collapsed and to what. PRESENT and FUTURE always agree.
- **FUTURE is a cursed lens (pink).** If any part of Echo is inside the FUTURE frame, Echo dies at once.
  Without this you could stretch FUTURE over the whole level and play inside it, seeing every collapsed
  missile in red. Now FUTURE is only for looking ahead: observe, move it away, then cross. In code:
  `windows.future.cursed: true` in `level4.ts`. The frame shows a "CURSED · KEEP OUT" badge, and PRESENT
  tints the overlapped area pink. If PRESENT is clicked on top of FUTURE, that area belongs to PRESENT
  and is safe.
- **No sensor or gates needed.** The missile stream itself is the barrier.

## Engine/UI needs

| Need | Owner | Notes |
|---|---|---|
| Missile pair entity: two versions (low/high or spot A/B), period, phase | P2 | Both versions deadly unless observed |
| "Observed" check: next pair inside the FUTURE frame (in its +2.5s view) → `PAIR_OBSERVED {pairId, outcome}` event | P2 + shared types | New event type in `WorldEvent` |
| Outcome from a seed (random per pair, per attempt) | P2 | Must match across windows |
| Renderer: blue superposed in PRESENT always; red/vanish only in FUTURE | P2 | |
| FUTURE: disappears after one observation, 4s cooldown, PAST not launched | P4 + P1 | Per-level window settings (README). Keep the window and show it dark/minimised; closing and reopening can be blocked as a pop-up |

## Open questions

- If the player observes a pair but misses its window, they wait for the cooldown and try again. Is that
  fine, or should there be a limit (e.g. 3 observations per attempt)?
- Should zone 1 always be height pairs and zone 2 spot pairs, or mix types later in the level?
- Should the real version get a tiny hint in PRESENT (e.g. a faint outline) on an easy mode?
