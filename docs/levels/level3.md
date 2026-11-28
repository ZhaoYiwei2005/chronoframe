# Level 03: Quantum Strike (working title)

**Teaches:** FUTURE = prediction. Watch the future, remember it, then live through it.
**Status:** Idea (redesigned). Needs engine + UI work.

## Settings

| Window | Time offset | Available for | Cooldown | Size | Needed? |
|---|---|---|---|---|---|
| PRESENT | 0.0s | infinite | – | 720×480 | always |
| PAST | – | **not available** in this level | – | – | no |
| FUTURE | **+5.0s** | from level start **until the missiles start** (7s after the trip), then goes dark | none: one forecast per attempt, reset on death | **400×300** (covers the field) | yes |

**Key timings** (T0 = moment Echo trips the sensor)

| Time | What happens |
|---|---|
| T0 | Sensor tripped. Random sequence armed (new seed every attempt) |
| T0 → T0+2 | Time to drag FUTURE over the field. FUTURE shows T0+5 → T0+7: calm |
| T0+2 → T0+7 | FUTURE shows the **whole sequence** (T0+7 → T0+12) |
| **T0+7** | Missiles start. **Left gate opens.** FUTURE goes dark ("signal lost") |
| T0+7 → T0+12 | The sequence: 3–4 missiles over 5s |
| **T0+13** | **Exit gate closes** (1s after the last missile) |

- Why +5s and a 7s delay: FUTURE shows k seconds ahead, so to see a 5s sequence in full you need
  k ≥ 5. The extra 2s before the first missile is drag time. Delay = k + 2.
- Field: ~380px between the gates. Running straight across takes ~2.6s, so the remaining ~3.4s is
  waiting and dodging.
- Death resets the clock (PR #19): the sensor re-arms, FUTURE comes back, and **a new random sequence**
  is drawn.

**Concept demo:** [media/level3_concept.mp4](media/level3_concept.mp4) (GIF: [media/level3_concept.gif](media/level3_concept.gif))

## Concept (P3)

1. **Sensor.** A detection beam near spawn. It's harmless, but tripping it arms a missile sequence.
   The player chooses *when* to trip it, so they can line up FUTURE first.
2. **Forecast.** Drag FUTURE over the field in the middle and watch the sequence that's about to happen.
   **The order, timing and positions are randomised on every retry**, so it can't be learned by heart;
   it has to be read each time.
3. **Signal lost.** When the missiles start, FUTURE goes dark and the left gate opens.
4. **Cross from memory.** The exit gate in front of the portal closes 1s after the last missile, so
   the player has to cross *during* the sequence.

## Missile types

Each type asks for a different response. A sequence draws 3–4 of them in random order.

| Type | Path | How to survive |
|---|---|---|
| **Low skimmer** | Flies right → left at ankle height (y ≈ 286), 320 px/s | **Jump** as it reaches you (airtime 0.56s) |
| **High skimmer** | Flies right → left at y ≈ 230, which only hits a *jumping* Echo | **Stay on the ground** |
| **Strike** | Drops on a spot (40px blast) | **Be somewhere else**: pass early or wait |
| **Barrage** | 3–4 strikes in a row covering ~120px for ~1.5s | **Stay put** until it ends |

### Generator rules (randomised per attempt)

- 3–4 missiles inside the 5s window, at most one barrage.
- At least 0.9s between missiles that cross Echo's path (a jump plus landing takes ~0.6s).
- Strikes land between the gates, never on the gate tiles.
- **Every sequence must be solvable.** A small checker simulates "run / wait / jump" choices and rerolls
  if no plan reaches the exit gate before it closes. The checker can live in `src/levels/`.
- Seeded at the trip, and the seed is stored with the trip event, so all three windows show the
  identical sequence (FUTURE's preview matches what really happens).

## How it looks (one random draw, as in the demo)

1. Trip the sensor, then drag FUTURE over the field. Echo waits behind the closed left gate,
   *outside* the forecast.
2. Forecast: low skimmer → barrage on the right side → high skimmer.
3. Signal lost, gate opens. Run; **jump** the low skimmer; **stop** before the barrage and wait it out;
   stay **grounded** while the high skimmer passes overhead; run for the exit.

## Rules that keep it fair

- **Gates are time-locked** (lock icon): windows don't shift them. Otherwise FUTURE over the left gate
  would open it 5s early and let the player cross before any missiles. *(New rule, engine work.)*
- **Echo stays out of the forecast area during the preview.** A window makes its area real at the
  shifted time, so missiles inside FUTURE would hit Echo 5s early. The closed left gate handles this.
- **Causality.** Before the trip, FUTURE shows a calm field: the cause hasn't happened yet.

## Engine/UI needs

| Need | Owner | Notes |
|---|---|---|
| Sensor trigger (non-lethal beam) → event carrying a random seed | P2 + shared types | Adds a new event type to `WorldEvent` |
| Missile sequence built from the seed (skimmers, strikes, barrage) | P2 | Must be identical in every window |
| Solvability checker + reroll | P3 | `src/levels/` |
| Time-locked gates | P2 | e.g. `timeLocked: true` on a gate |
| One trigger opening the left gate and closing the exit gate | P2 | Today one lever targets one gate. The exit gate fits the existing gate fields (`chargeDuration 0`, `stayOpenDuration 13`) |
| FUTURE available until the sequence starts, then dark; PAST not launched | P4 + P1 | Uses the per-level window settings (README). Keep the window and show it dark; closing and reopening windows can be blocked as pop-ups |

## Open questions

- "Avoidable" sensor: if the player never trips it, nothing opens. Should that be the only way forward
  (trip it when ready), or can it be jumped, with a different route that's worse?
- Should a death mid-sequence restart instantly, or show the sequence that killed you first?
- 3 or 4 missiles? Tune after playtesting.
