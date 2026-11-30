# IA de Simulação (Plano B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the trivial `DropAI` with a real opponent: it rebuilds an invisible copy of its own tower, simulates candidate placements with the real physics, plays the best one with the same controls as the human, uses spells with judgment (curses always), and comes in three difficulties.

**Architecture:** New `src/ai/` folder. A **snapshot** clones a `Board` into a fresh simulation `Board` (own Planck world). **Candidates** (x × rotation) are pre-ranked by a cheap geometric probe, then the best N are **simulated** (piece dropped from just above its landing spot, ~1 s settle) and **scored**. A **Planner** spreads that work across frames under a per-AI time budget. The **AIController** replans every 2 s (and immediately when something invalidates the plan), drives the piece with `Input` pulses, and asks a **spell brain** when to press `cast`. Controllers now receive a read-only match context.

**Tech Stack:** TypeScript, Planck.js 1.5, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-modo-corrida-ia-design.md` (section "IA"). Builds on Plan A (`docs/superpowers/plans/2026-11-30-corrida-base.md`, merged).

## Global Constraints

- The AI never teleports pieces: it only produces `Input` (move/rotate/softDrop/cast pulses) like the human. It never looks at pieces beyond `board.next` (what the human also sees).
- Replan every **2 s** while a piece falls, and immediately when invalidated: new active piece, held piece reset by a curse, a placed piece removed/lost, or the plan's target no longer reachable.
- Simulated drop starts **just above the landing point** (top of the column + ~1 block), not at spawn height; settle **~1.5 s** after landing (this plan uses 1.0 s settle at sim dt 1/30, see Task 4 — within the spec's "~1,5–2 s per candidate" total).
- The snapshot copies: shapes/defs, positions, angles, velocities, material statuses (soap/wet/burned/weed), hardened (static) pieces, floating (air) pieces with their anchors, floating islands, water cells, active quake time.
- Curses: cast as soon as held. Spells: the criteria in Task 6. If ≤ **3 s** remain before the magic is swapped and a harmless spell (water, earth — non-arcane) is still held, cast it.
- The AI does not use the push (U/I) in this plan.
- Difficulties **Fácil / Normal / Difícil** (default Normal) vary reaction time, chance to pick the 2nd/3rd best, number of candidates simulated, soft-drop use and CPU budget. Target strength: Normal beatable with effort, Difícil usually wins, Fácil loses to an attentive player.
- Performance target: smooth on desktop with 3 AIs, on phone with 1. The human's frame must never stall for AI thinking (work is time-sliced by a per-frame budget).
- All calibrated physics values stay unchanged.

## Review Focus

- The snapshot must be fully isolated: stepping a simulation must never move, create or destroy anything in the real board (and the real board's events/stats must not change). (Task 2 test)
- A candidate that drops the piece into the sea must always lose to any candidate that lands on the tower or island. (Task 4 test)
- Curse while the AI is mid-move: the held piece jumps back to spawn — the AI must replan instead of steering toward a stale x. (Task 5 test)
- Spell brain must not cast a spell when there is no active piece and the spell needs one (earth/air enchant the held piece) — otherwise the enchant goes to the queue silently. (Task 6 test)
- Time budget: one `poll()` must not run longer than its budget plus one candidate's simulation (no unbounded loops when many candidates remain). (Task 5 test)

---

### Task 1: Match context for controllers, AI factory with difficulty

**Files:**
- Modify: `src/controllers.ts`, `src/match.ts`, `src/main.ts`, `src/config.ts`, `index.html`
- Test: `tests/match.test.ts`

**Interfaces:**
- Produces:
  - `controllers.ts`: `export interface MatchView { opponents: Board[]; gemHeight: number; timeToSwap: number }` (seconds until the shared magic clock swaps magic); `Controller.poll(dt: number, board: Board, ctx: MatchView): Input`.
  - `export type Difficulty = 'easy' | 'normal' | 'hard'`.
  - `Match` constructor's factory becomes `makeAI: (index: number, difficulty: Difficulty) => Controller`; `MatchConfig` gains `difficulty: Difficulty`; `Match.step` builds a `MatchView` per player (opponents = every other player's board; `timeToSwap = p.spellInterval - magicCharge`).
  - `config.ts`: `DEFAULTS.aiDifficulty = 1` (0 easy, 1 normal, 2 hard), not a slider; panel button "Dificuldade: Fácil/Normal/Difícil" in the 'Corrida' group cycles it and restarts the match (same pattern as the "IAs" button). Do **not** bump the params storage key (new keys merge over DEFAULTS).
  - `DropAI` stays (it ignores `ctx`) and remains the factory until Task 5 swaps in `AIController`.
- [ ] **Step 1: Failing tests**: `ctx lists the other boards as opponents` (aiCount 2: a spy controller for player 1 records `ctx.opponents` = boards of players 0 and 2); `ctx.timeToSwap counts down` (after 60 frames ≈ `spellInterval - 1`); `makeAI receives index and difficulty` (factory spy called with `(1,'normal')`, `(2,'normal')`).
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** `npm test` + `npx tsc --noEmit` PASS.
- [ ] **Step 5:** Commit `feat(ai): match context for controllers and difficulty setting`.

### Task 2: Test piece placement and board snapshot

**Files:**
- Modify: `src/board.ts`, `src/spells.ts` (only if a field must become readable)
- Create: `src/ai/snapshot.ts`
- Test: `tests/ai/snapshot.test.ts`

**Interfaces:**
- Produces:
  - `Board.placeTestPiece(def: PieceDef, x: number, rot: number, y: number, opts?: { enchant?: Element | null; soap?: boolean }): void` — creates the active piece exactly like `spawn()` would (light controlled density, gravity scale 0, fixtures for parity `rot % 2`, `targetX = x`, `targetRot = rot`, angle `rot·π/2`) but at the given position and without touching the bag/`next`.
  - `Board.gridX(def: PieceDef, rot: number, x: number): number` — snaps an x to the half-block grid the active piece uses for that rotation (reuse the logic of `gridOffset`).
  - `snapshot.ts`: `export function cloneBoard(real: Board, simParams?: Partial<Params>): Board` — a new `Board({ ...real.p, ...simParams })` with `spawnPaused = true`, no active piece, and a copy of: every placed body (def, position, angle, linear/angular velocity, `isStatic`), its `status` (then `refreshMaterial`), `placedOrder` order, `spells.floaties` (same anchors/angle), `spells.floatIslands` (same size/position), `spells.waterCells`, `curses.quakeTime`, `towerTop`. Default `simParams`: `{ substeps: 2 }`.
- [ ] **Step 1: Failing tests**:
  - `clone has the same pieces in the same places` (after `stressTower(3)` + 60 steps: same `placed.size`, each clone body within 0.001 of its source position/angle, same defs in `placedOrder` order).
  - `stepping the clone never touches the real board` (Review Focus): record real positions/`placed.size`/`events.length`/`lost`; step the clone 120 frames after `placeTestPiece`; real unchanged.
  - `statuses, hardened and floating pieces are copied`: mark one piece soap and one burned, harden one (`setStatic`), register one floaty → clone has the same statuses, `isStatic`, a floaty entry, and equal friction on its fixtures.
  - `placeTestPiece creates a controllable piece`: `placeTestPiece(I def, 1.5, 1, 6)` → `active` exists, angle ≈ π/2, `targetX === 1.5`; stepping 300 frames releases it onto the island (`active === null`, `placed.size === 1`).
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS (+ tsc).
- [ ] **Step 5:** Commit `feat(ai): board snapshot and test-piece placement`.

### Task 3: Candidates and geometric pre-ranking

**Files:**
- Create: `src/ai/candidates.ts`
- Test: `tests/ai/candidates.test.ts`

**Interfaces:**
- Consumes: `Board.gridX`, `Board.p` (`islandWidth`, `moveStep`).
- Produces:
  - `export interface Candidate { x: number; rot: number; landY: number; support: number; probe: number }`.
  - `export function listCandidates(board: Board, def: PieceDef): Candidate[]` — every rotation 0..3 (skip duplicates for symmetric shapes: the O piece needs only rot 0; I/S/Z only 0–1), every grid x from `-(islandWidth/2 + 3)` to `+(islandWidth/2 + 3)` in `moveStep` steps. For each: cast a ray down from above the tower at each bottom cell's column (via `board.world.rayCast`, ignoring the active piece) to find the surface; `landY` = the piece center height when its lowest-resting cell touches the highest surface under it; `support` = fraction of bottom cells whose surface is within 0.15 of their bottom (0..1; 0 if over the sea); `probe` = cheap score `2·support − 0.6·(landY − board.towerTop) − (support === 0 ? 100 : 0)`.
  - `export function topCandidates(board: Board, def: PieceDef, n: number): Candidate[]` — `listCandidates` sorted by `probe` desc, first `n`.
- [ ] **Step 1: Failing tests**:
  - `covers every reachable x and needed rotation`: for O on an empty island → only rot 0, x values span ±(islandWidth/2 + 3) on the grid; for I → rots {0,1}.
  - `support is 1 on the flat island and 0 over the sea`.
  - `overhang has partial support`: crate placed at x=0; an I (rot 0) at x=2.5 → `0 < support < 1`.
  - `pre-ranking prefers full support`: `topCandidates(board, O, 5)` all have `support === 1`.
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(ai): placement candidates with geometric probe`.

### Task 4: Simulate and score a candidate

**Files:**
- Create: `src/ai/evaluate.ts`
- Test: `tests/ai/evaluate.test.ts`

**Interfaces:**
- Consumes: `cloneBoard`, `Board.placeTestPiece`, `Candidate`.
- Produces:
  - `export interface SimResult { landed: boolean; lost: number; heightGain: number; top: number; tilt: number; residual: number; roughness: number; holes: number; support: number }`.
  - `export function simulate(real: Board, def: PieceDef, c: Candidate, opts?: { enchant?: Element | null; soap?: boolean }): SimResult` — `cloneBoard(real)`, `placeTestPiece(def, c.x, c.rot, c.landY + 1.2, opts)`, step at **dt 1/30** with `EMPTY_INPUT` until `active === null` or 1.5 s, then **1.0 s** more. `lost` = pieces removed or below y 0 (compare against the clone's start); `heightGain = clone.towerTop − real.towerTop`; `tilt` = Σ|angle − nearest quarter turn| over pieces that were not static (radians); `residual` = clone `maxSpeed` at the end; `roughness` = Σ|h[i] − h[i+1]| of the top profile sampled every 0.5 block across the island (raycasts); `holes` = number of those sample columns that have, between the island top (y 0) and the column's top surface, an empty vertical run ≥ 0.9 block (probe with point queries every 0.25 block); `support` from `c`.
  - `export interface Weights { height: number; lost: number; tilt: number; residual: number; roughness: number; holes: number; support: number; gem: number }`, `export const DEFAULT_WEIGHTS: Weights = { height: 1.0, lost: 12, tilt: 4, residual: 2, roughness: 0.35, holes: 1.0, support: 0.8, gem: 1.5 }`.
  - `export function score(r: SimResult, gemHeight: number, w?: Weights): number` = `w.height·heightGain − w.lost·lost − w.tilt·tilt − w.residual·residual − w.roughness·roughness − w.holes·holes + w.support·support + (top ≥ gemHeight − 6 ? w.gem·heightGain : 0) − (landed ? 0 : 50)`.
- [ ] **Step 1: Failing tests**:
  - `dropping into the sea always loses` (Review Focus): on an empty island, best score among supported candidates > score of a candidate at x = islandWidth/2 + 3 (over the sea).
  - `covering a hole is penalized`: crates at x=-1.5 and x=1.5 leave a 1-wide, 2-high gap at x=0; for the I piece, the horizontal candidate lying across the gap (rot 0, x=0) has `holes > 0`, and the vertical candidate in the gap (rot 1, x=0) has `holes === 0` and a higher score.
  - `flat beats tipping`: a crate on the island; O on top centered (x=0) scores higher than O at x=1.5 (overhang that tips).
  - `simulate does not change the real board` (Review Focus, repeat of Task 2 at this level): real `placed.size`, positions and `lost` unchanged after 10 simulations.
  - `cost guard`: one `simulate` on a 10-piece tower finishes in < 60 ms (log the measured time in the report).
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(ai): simulate and score placements`.

### Task 5: Planner (time-sliced) and AIController (execution, replanning)

**Files:**
- Create: `src/ai/difficulty.ts`, `src/ai/planner.ts`, `src/ai/aiController.ts`
- Modify: `src/main.ts` (factory → `AIController`)
- Test: `tests/ai/planner.test.ts`, `tests/ai/aiController.test.ts`

**Interfaces:**
- Consumes: `topCandidates`, `simulate`, `score`, `MatchView`, `Difficulty`.
- Produces:
  - `difficulty.ts`: `export interface DifficultyProfile { reaction: number; candidates: number; pickWeights: number[]; softDrop: boolean; budgetMs: number; spellSkip: number }` and
    `export const DIFFICULTY: Record<Difficulty, DifficultyProfile> = { easy: { reaction: 0.6, candidates: 8, pickWeights: [0.6, 0.25, 0.15], softDrop: false, budgetMs: 1.5, spellSkip: 0.5 }, normal: { reaction: 0.35, candidates: 16, pickWeights: [0.85, 0.15], softDrop: true, budgetMs: 3, spellSkip: 0.15 }, hard: { reaction: 0.15, candidates: 28, pickWeights: [1], softDrop: true, budgetMs: 5, spellSkip: 0 } }` (`spellSkip` = chance to ignore a spell decision for that window).
  - `planner.ts`: `export class Planner { start(board: Board, def: PieceDef, opts: { enchant: Element | null; soap: boolean }, n: number, gemHeight: number): void; work(budgetMs: number): boolean /* true when done */; ranked(): { c: Candidate; r: SimResult; s: number }[]; get done(): boolean; get starts(): number }` — `start` computes `topCandidates(n)`; `work` simulates candidates one at a time while `performance.now()` is within the budget (always at least one per call), returns `done`.
  - `aiController.ts`: `export class AIController implements Controller { constructor(difficulty: Difficulty, rng?: () => number); poll(dt, board, ctx): Input; readonly planner: Planner }`.
    - Replan triggers (Global Constraints): new active piece (body identity changed), held piece y jumped up by > 2 blocks since last frame (curse reset), `board.lost` or `board.placed.size` decreased, or 2 s since the last plan start.
    - While planning, keep steering toward the previous plan if any; when `done`, pick from `ranked()` using `pickWeights` with `rng`.
    - Steering: after `reaction` seconds from plan pick, emit at most one rotate pulse per 6 frames toward the target rotation (shortest direction), then one move pulse per 6 frames toward the target x (`moveLeft`/`moveRight`), `softDrop` only when x and rotation match and `profile.softDrop`.
    - `cast` decided by `SpellBrain` (Task 6) — in this task: cast only curses (immediately) so the tests have a working AI.
  - `main.ts`: factory `(i, d) => new AIController(d)`; `DropAI` kept for tests.
- [ ] **Step 1: Failing tests**:
  - Planner: `finishes and ranks`: start on a 3-crate tower with O, call `work(1000)` → `done`, `ranked()` sorted by `s` desc, length ≤ n.
  - Planner: `respects the budget` (Review Focus): with n = 16 and `work(2)`, each call's duration < 2 ms + the slowest single simulation measured in that run (+5 ms slack); calls until done ≥ 2.
  - AIController: `builds a taller tower than DropAI and loses no more pieces`: race 1v1 headless where player 0 is idle and player 1 is `AIController('normal', seeded rng)`, vs. the same with `DropAI`; after 60 s simulated (dt 1/60): AI `towerTop ≥ DropAI towerTop` and AI `lost ≤ DropAI lost`.
  - AIController: `replans after a curse resets the held piece` (Review Focus): during a fall, opponent casts quake at it → `planner.starts` increases within 2 frames and the next move pulses head toward the new plan's x.
  - AIController: `never moves without input`: across 600 frames, every frame where the active piece's `targetX` changes coincides with an emitted move pulse (spy on poll output).
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(ai): time-sliced planner and AI controller`.

### Task 6: Spell brain

**Files:**
- Create: `src/ai/spellBrain.ts`
- Modify: `src/ai/aiController.ts`
- Test: `tests/ai/spellBrain.test.ts`

**Interfaces:**
- Consumes: `Board`, `MatchView`, the chosen plan `{ c: Candidate; r: SimResult } | null`, `DifficultyProfile.spellSkip`.
- Produces: `export function shouldCast(board: Board, ctx: MatchView, plan: { c: Candidate; r: SimResult } | null, rng: () => number, skip: number): boolean`. Rules (spec "Magias da IA"):
  - curse held → `true`.
  - spell held: if `rng() < skip` → `false` (this window). Otherwise by element:
    - `earth` (non-arcane): active piece exists AND (`plan.r.tilt > 0.15` OR `plan.r.residual > 0.3` OR `board.maxSpeed > 0.5`).
    - `air` (non-arcane): active piece exists AND `plan.c.support < 0.6`.
    - `water` (non-arcane): any `ctx.opponents[i].curses.slot` is set.
    - `fire` (non-arcane): the last placed piece (last of `placedOrder` still in `placed`, not static) is tilted more than 20° from its nearest quarter turn.
    - arcane `air`/`water`: `true` (affect next pieces); arcane `earth`: `board.towerTop > 4`; arcane `fire`: `plan` roughness > 3.
    - expiry: `ctx.timeToSwap ≤ 3` and element is `water` or `earth` (non-arcane) → `true`, except earth still requires an active piece.
- `AIController` uses `shouldCast` instead of curse-only casting, evaluated at most once per 0.5 s.
- [ ] **Step 1: Failing tests** (build `Board` states directly; `rng = () => 0.99` to disable skipping):
  - `curse is cast immediately`.
  - `water waits for an opponent curse`: false with no opponent slot; true once an opponent holds a curse.
  - `earth needs an active piece` (Review Focus): earth held, risky plan, `active === null` → false; with active → true.
  - `air on overhang`: plan support 0.4 → true; 1.0 → false.
  - `fire after a bad piece`: last piece rotated 35° → true; upright → false.
  - `expiry casts harmless spells`: water held, no opponent curse, `timeToSwap = 2` → true; fire held, `timeToSwap = 2` → false.
  - `skip respects difficulty`: `rng = () => 0` with skip 0.5 → false for a spell that would be true.
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(ai): spell brain`.

### Task 7: Difficulty check, performance bench, in-game verification

**Files:**
- Create: `scripts/bench-ai.ts` (run with `npx vite-node scripts/bench-ai.ts` or `npx tsx`; add `"bench:ai"` script), `tests/ai/difficulty.test.ts`
- Modify: whatever the bench/verification shows must change (weights in `DEFAULT_WEIGHTS`, budgets in `DIFFICULTY`) — record every change and its reason in the report.

**Interfaces:**
- Consumes: everything above.
- [ ] **Step 1: Tests**: `hard always picks the best` (seeded rng, 20 picks over a fixed ranked list → index 0 every time); `easy sometimes picks 2nd/3rd` (rng sequence → at least one non-zero index in 20 picks); `easy never soft-drops`.
- [ ] **Step 2: Bench**: headless race with 3 AIs (`normal`) for 60 s simulated; print average and p95 milliseconds of AI work per frame (sum over AIs) and of the whole `match.step`. Target: average AI time ≤ 8 ms per frame, p95 ≤ 12 ms. If over, lower `budgetMs`/`candidates`, then re-run; record numbers before/after in the report.
- [ ] **Step 3: Strength check**: headless 1v1, `hard` AI vs `easy` AI, 5 races with different seeds, `gemHeight` 20 → hard wins ≥ 4. If not, tune `DEFAULT_WEIGHTS` and record.
- [ ] **Step 4: Browser verification** (dev server `spike-fisica` at http://localhost:5173): play 1v1 on Normal — the fox builds a sensible tower (no constant falling pieces), moves and rotates visibly before dropping, casts curses at you, uses spells sometimes; 3 AIs keep the game smooth (fps in HUD); difficulty button cycles and restarts. Screenshot. Console clean.
- [ ] **Step 5:** `npm test` + `npx tsc --noEmit` PASS; commit `feat(ai): difficulty tuning and AI bench`.
