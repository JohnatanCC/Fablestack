# Modo Corrida — Base (Plano A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the single-tower prototype into a playable race: human vs. 1 (up to 3) opponent boards side by side, one global camera with zoom, side progress bar, solo view, the Power Gem with channeling and victory — opponents driven by a trivial "drop" AI. (The simulating AI, its spell logic and difficulties are **Plan B**, written after this one ships.)

**Architecture:** Today `Game` (`src/game.ts`) is one physics world + one player. Split it into `Board` (one Planck world, one tower, its spells/curses/effects — everything `Game` does now) and `Match` (players, shared 30 s magic clock, curse routing to the target board, Gem/victory rules). Controllers produce each board's `Input` (human keyboard/touch, or AI). Rendering draws every board in one scene with a horizontal offset per island under one camera.

**Tech Stack:** TypeScript, Vite, Planck.js 1.5, Canvas 2D, Vitest (new, for headless logic tests).

**Spec:** `docs/superpowers/specs/2026-11-30-modo-corrida-ia-design.md`

## Global Constraints

- All existing calibrated physics/feel values stay as they are and are shared by every board (gravity 10, friction 1.2, adhesion 0.5, substeps 3, hitbox insets, impact/push forces…). Nothing in this plan changes `DEFAULTS` except adding new keys.
- Each board has its **own Planck `World`**; boards never interact physically.
- Each player has its **own piece bag** and its own random element/arcane draw; the **magic clock is shared**: every 30 s every player gets a magic at the same time; rhythm 3 spells → 1 curse; a new magic replaces an unused one; `J` casts whichever is held.
- Curse target = the other player with the tallest `towerTop`; the target's water bubble blocks it; an applied curse resets the target's held piece.
- Gem at `gemHeight` (default **30** blocks). While a player's `towerTop >= gemHeight`, that player's pieces **stop spawning** (a piece already in hand keeps falling). Channel ring = that board's existing `stableTime`; reaching **3 s** wins. Dropping below the line resumes spawning and zeroes the ring.
- One global camera follows the highest tower and zooms to frame the towers, clamped between min `viewHeight` (24) and max **44**; solo view = current single-tower camera on the human; solo is **on by default on touch devices** (`matchMedia('(pointer: coarse)')`).
- Training mode ("Treino") = today's game: 1 player, no Gem, no AI, curses fall on your own tower.
- UI text in Portuguese.

## Review Focus

- Curse cast at an opponent who has the bubble up: curse is consumed, bubble pops, opponent's held piece is **not** reset. (Task 2 test)
- Tower reaches the Gem line then collapses below it: spawning resumes and the ring returns to 0. (Task 3 test)
- After victory: no more magic grants, controllers ignored, physics keeps running for the collapse animation; `restart()` gives fresh boards and clears winner. (Task 3 test)
- With 2+ AIs, a curse goes to the tallest *other* tower, never back to the caster. (Task 2 test)
- Window aspect changes (desktop wide vs. phone): camera always fits every island horizontally or hits the max zoom. (Task 4 test)

---

### Task 0: Repository and test runner

**Files:**
- Create: `.gitignore` (repo root `Fablestack/`), `spike-fisica/vitest.config.ts`, `spike-fisica/tests/sanity.test.ts`
- Modify: `spike-fisica/package.json`

- [ ] **Step 1:** `git init` in `C:\Users\W10\Documents\Projetos\Fablestack`; `.gitignore` with `node_modules/`, `dist/`, `.claude/settings.local.json`.
- [ ] **Step 2:** `npm i -D vitest` in `spike-fisica`; add script `"test": "vitest run"`; `vitest.config.ts` with `test.environment = 'node'`, `include: ['tests/**/*.test.ts']`.
- [ ] **Step 3: Sanity test** — `tests/sanity.test.ts`: create `new Game({ ...DEFAULTS })`, step 120× with an all-false input, expect `game.active` not null (a piece spawned).
- [ ] **Step 4:** `npm test` → PASS; `npx tsc --noEmit` → no errors.
- [ ] **Step 5:** Commit everything as the baseline: `git add -A && git commit -m "chore: baseline prototype, design docs, vitest"`.

### Task 1: `Game` → `Board` (no visible change)

**Files:**
- Rename: `src/game.ts` → `src/board.ts` (`git mv`), class `Game` → `Board`
- Modify: `src/spells.ts`, `src/curses.ts`, `src/render.ts`, `src/main.ts`, `src/effects.ts` (imports/types only, plus the changes below), `src/input.ts`
- Test: `tests/board.test.ts`

**Interfaces:**
- Produces:
  - `export class Board` — same public members as today's `Game`, **minus** `magicCharge`, `spellsSinceCurse`, `magicRatio`, `nextIsCurse`, `updateMagicClock` (move to `Match` in Task 2).
  - `Input` loses the `curse` field (`J`/`cast` is the only magic key).
  - `board.spawnPaused: boolean` (default `false`): when true, `step()` does not count down/spawn a new piece; an existing `active` piece keeps falling.
  - `board.onCurseCast: (c: Curse) => void` — called by `castMagic()` when the held magic is a curse (slot cleared first). Default: `(c) => this.receiveCurse(c)` (training: own tower).
  - `board.receiveCurse(c: Curse): boolean` — if `spells.blockCurse()` → push `curseCast` event with `blocked: true`, return `false`; else `curses.apply(c)`, reset held piece, push `curseCast` (`blocked: false`), return `true`.
  - `board.shatter(): void` — every placed piece made dynamic (`setDynamic()` for hardened ones) with random velocity `x ∈ [-6, 6]`, `y ∈ [4, 10]`; push one `explode` event at `(0, towerTop)`.
  - `curses.apply(c: Curse): void` replaces `curses.cast()`; holds no slot logic and no bubble check. `curses.grant(c?)`/`curses.slot` stay (the held curse lives on the caster's board).
  - Curse projectiles (fireball, meteors) start from the **sky above the target** — fireball origin `(topX - 8, topY + 12)` — not from `spells.origin` (that is the caster's knight in another world).

- [ ] **Step 1: Write failing tests** in `tests/board.test.ts`:
  - `spawnPaused blocks new pieces`: `b.spawnPaused = true`, step 120 → `b.active === null`.
  - `active piece keeps falling while paused`: step until `b.active` exists, record y, set `spawnPaused = true`, step 30 → active y decreased.
  - `curse is routed through onCurseCast`: `b.curses.grant({ element: 'earth', arcane: false })`, `b.onCurseCast = spy`, `b.castMagic()` → spy called once with `{ element: 'earth', arcane: false }`, `b.curses.slot === null`.
  - `bubble blocks a received curse`: `b.spells.grant({ element:'water', arcane:false }); b.castMagic()` → `b.receiveCurse({ element:'earth', arcane:false })` returns `false`, `b.curses.quakeTime === 0`, `b.spells.bubbleTime === 0`.
  - `received curse applies and resets held piece`: with an active piece moved to `x = 3`, `receiveCurse(earth)` → `true`, `quakeTime === 3`, active x back to `b.spawnX(b.active)`.
- [ ] **Step 2:** `npm test` → these FAIL (no `Board`).
- [ ] **Step 3:** Do the rename and the interface changes above; update imports everywhere (including `tests/sanity.test.ts`); `main.ts` temporarily keeps its own magic clock calls removed — HUD lines that read `magicCharge`/`nextIsCurse` are left for Task 5 (comment them out with `// Task 5`).
- [ ] **Step 4:** `npm test` → PASS; `npx tsc --noEmit` clean; run the app (`.claude/launch.json` → `spike-fisica`) — the single tower plays as before, test-spell/curse buttons still work on your own tower.
- [ ] **Step 5:** Commit `refactor: split Game into Board; route curses through receiveCurse`.

### Task 2: Controllers and `Match` core

**Files:**
- Create: `src/controllers.ts`, `src/match.ts`
- Test: `tests/match.test.ts`

**Interfaces:**
- Consumes: `Board`, `Board.receiveCurse`, `Board.onCurseCast`, `Controls.poll(dt)` (`src/input.ts`).
- Produces:
  - `controllers.ts`:
    - `export interface Controller { poll(dt: number, board: Board): Input }`
    - `export const EMPTY_INPUT: Input` (all false)
    - `export class HumanController implements Controller { constructor(controls: Controls) }` — returns `controls.poll(dt)`.
    - `export class DropAI implements Controller` — returns `EMPTY_INPUT` except `cast: true` whenever `board.spells.slot || board.curses.slot`.
  - `match.ts`:
    - `export type Animal = 'cat' | 'fox' | 'rabbit' | 'bear'` (player 0 = cat/human; AIs fox, rabbit, bear)
    - `export interface Player { index: number; board: Board; controller: Controller; animal: Animal; human: boolean; channel: number }`
    - `export interface MatchConfig { mode: 'race' | 'training'; aiCount: 1 | 2 | 3 }`
    - `export const ISLAND_SPACING = 20; export const CHANNEL_TIME = 3; export const SPELLS_PER_CURSE = 3;`
    - `export class Match { players: Player[]; state: 'playing' | 'ended'; winner: Player | null; magicCharge: number; spellsSinceCurse: number; events: MatchEvent[]; constructor(p: Params, cfg: MatchConfig, human: Controller, makeAI: () => Controller); get human(): Player; get magicRatio(): number; get nextIsCurse(): boolean; step(dt: number): void; restart(cfg?: MatchConfig): void; curseTarget(from: Player): Player | null; islandX(index: number): number }`
    - `export type MatchEvent = { type: 'victory'; winner: number }`
  - Training mode: one player, its `onCurseCast` stays the Board default.
  - Race mode: each player's `board.onCurseCast = (c) => this.curseTarget(player)?.board.receiveCurse(c)`.
  - `step(dt)`: for each player `board.step(dt, state === 'playing' ? controller.poll(dt, board) : EMPTY_INPUT)`; then the magic clock (only while playing): `magicCharge += dt`; at `p.spellInterval` → reset, clear every board's `spells.slot`/`curses.slot`, then if `nextIsCurse` grant a curse to **every** player and `spellsSinceCurse = 0`, else a spell to every player and `spellsSinceCurse++`.
  - `curseTarget(from)`: among players other than `from`, highest `board.towerTop` (ties → lowest index); `null` if none.
  - `islandX(i) = i * ISLAND_SPACING`.

- [ ] **Step 1: Write failing tests** in `tests/match.test.ts` (use `new Match({ ...DEFAULTS }, cfg, idle, () => new DropAI())` where `idle: Controller = { poll: () => EMPTY_INPUT }`):
  - `race 1v1 has two players, training has one`.
  - `magic clock grants every player at the same time`: with `p.spellInterval = 1`, step 61 frames → every board has `spells.slot` set.
  - `rhythm 3 spells then 1 curse`: record per-interval which slot type player 0 got over 8 intervals (clearing slots each time) → `['S','S','S','C','S','S','S','C']`.
  - `curse goes to the opponent`: player 0 `curses.grant(earth)`; `players[0].board.castMagic()` → `players[1].board.curses.quakeTime === 3`, `players[0].board.curses.quakeTime === 0`.
  - `curse target is the tallest other tower` (aiCount 2): `stressTower(2)` on player 2, `stressTower(1)` on player 1, step 60 → `curseTarget(players[0]).index === 2`; `curseTarget(players[2]).index === 1`.
  - `opponent bubble blocks the curse` (Review Focus): opponent casts water bubble, player 0 casts quake at it → opponent `quakeTime === 0`, `bubbleTime === 0`, its held piece x unchanged.
  - `training curse hits own tower`: training match, player 0 casts quake → own `quakeTime === 3`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement `controllers.ts` and `match.ts` per the interfaces.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: Match with shared magic clock, curse routing and DropAI`.

### Task 3: Gem, channeling, victory, restart

**Files:**
- Modify: `src/match.ts`, `src/config.ts`
- Test: `tests/match.test.ts`

**Interfaces:**
- Consumes: `Board.spawnPaused`, `Board.stableTime`, `Board.towerTop`, `Board.shatter()`.
- Produces: `Params.gemHeight` (default `30`, slider 8–60 step 1, group `'Corrida'`, label `'Altura da Gema'`); `Player.channel` (seconds, 0..3); `Match.state`/`winner`/`events` as declared in Task 2. Bump the params storage key version.

Rules inside `Match.step` (race mode only, while `state === 'playing'`), per player after the boards step:
`atGem = board.towerTop >= p.gemHeight`; `board.spawnPaused = atGem`; `channel = atGem ? min(board.stableTime, CHANNEL_TIME) : 0`; first player reaching `CHANNEL_TIME` → `state = 'ended'`, `winner`, push `{ type: 'victory', winner }`, call `shatter()` on every other board. After the end, boards keep stepping with `EMPTY_INPUT` and the magic clock stops.

- [ ] **Step 1: Write failing tests** (use `p.gemHeight = 6`; `stressTower(4)` gives a stable top ≈ 8):
  - `spawning stops at the Gem line`: player 1 `stressTower(4)`, step 240 → `players[1].board.spawnPaused === true`, `players[0].board.spawnPaused === false`.
  - `channel fills while stable and wins`: after the above, step until `state === 'ended'` (max 600 frames) → `winner.index === 1`, an event `{ type: 'victory', winner: 1 }` exists.
  - `losers shatter`: player 0 had `stressTower(2)`; after victory step 120 → player 0 `towerTop < 2`.
  - `collapse below the line resumes spawning and zeroes the ring` (Review Focus): reach the line, then remove the top two placed pieces via `board.removePiece`, step 60 → `spawnPaused === false`, `channel === 0`.
  - `no magic after the end` (Review Focus): after victory, `p.spellInterval = 1`, step 120 → no board has a slot.
  - `restart resets everything` (Review Focus): `restart()` → `state === 'playing'`, `winner === null`, every board `placed.size === 0`, `magicCharge === 0`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: Power Gem channeling, victory and restart`.

### Task 4: Camera targeting

**Files:**
- Create: `src/camera.ts`
- Test: `tests/camera.test.ts`

**Interfaces:**
- Consumes: `Match.islandX`, `Match.players`, `Match.human`, `Params.viewHeight`, `Params.islandWidth`.
- Produces: `export interface Cam { x: number; y: number; viewHeight: number }`, `export const MAX_VIEW_HEIGHT = 44`, `export function cameraTarget(match: Match, aspect: number, solo: boolean, p: Params): Cam` (aspect = width / height of the canvas).

Rules (pure function; smoothing stays in `main.ts`):
- Solo (or training): `x = islandX(human.index)`, `viewHeight = p.viewHeight`, `y = max(viewHeight * 0.3, humanTop + viewHeight * 0.1)` (today's formula).
- Global: horizontal span = from `islandX(0) - (p.islandWidth/2 + 8)` to `islandX(last) + (p.islandWidth/2 + 8)`; `x` = its middle; `vh = clamp(max(p.viewHeight, span / aspect, (topMax - topMin) + 10), p.viewHeight, MAX_VIEW_HEIGHT)`; `y = max(vh * 0.3, topMax + vh * 0.1)` (follows the leader).

- [ ] **Step 1: Write failing tests**:
  - `solo centers on the human island with base zoom`.
  - `global centers between the islands` (1v1 → `x === ISLAND_SPACING / 2`).
  - `global fits all islands horizontally` (Review Focus): for aspects `16/9`, `4/3`, `2/1`, `1/1`: `cam.viewHeight * aspect >= span` **or** `cam.viewHeight === MAX_VIEW_HEIGHT`.
  - `global follows the highest tower`: player 1 `stressTower(6)` (top ≈ 12) → `cam.y >= 12 - cam.viewHeight / 2 + 1` and the top is inside the view.
  - `zoom never exceeds the max` with 4 players on aspect `1/1`.
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: global camera targeting with zoom`.

### Task 5: Draw every board in one scene

**Files:**
- Modify: `src/render.ts`, `src/effects.ts`, `src/knight.ts`, `src/main.ts`, `src/config.ts`, `index.html`

**Interfaces:**
- Consumes: `Match`, `cameraTarget`, `Cam`, `Animal`, `Player.channel`, `CHANNEL_TIME`.
- Produces:
  - `render(ctx, w, h, match: Match, view: View, fx: Effects)` with `View = { cam: Cam; debug: boolean; time: number; knights: KnightState[]; solo: boolean }`. Sky, water and height lines drawn once; each board drawn by an internal `drawBoard(…, offsetX)` that adds `match.islandX(i)` to every world x (island, pieces, decorations, floating islands, bubble, storm, cloud, bolt, projectiles, fireballs).
  - Gem drawn in race mode at `(islandX center of each board, gemHeight)`: a dashed horizontal line across each island's area and one big purple crystal above the leader's island; each player's channel ring (arc filling `channel / CHANNEL_TIME`) drawn at its tower top when `channel > 0`.
  - `fx.handle(ev: GameEvent, offsetX: number)` — all event positions shifted by `offsetX`.
  - `KnightState.animal: Animal`; `drawKnight` varies by animal (cat: today's look; fox: orange-red, white muzzle, pointed ears; rabbit: white, long ears; bear: brown, round ears) and is placed at `islandX(i) - (p.islandWidth/2 + 3.2)`; `export function drawHead(ctx, animal: Animal, cx: number, cy: number, r: number)` for the side bar.
  - Spell badge: only the human's (DOM, as today). AI magic is not shown in this plan.
  - `main.ts`: owns `match` (race 1v1 by default), steps it with the fixed timestep, smooths `view.cam` toward `cameraTarget()` (same exponential smoothing as today, applied to x, y and viewHeight), feeds `match.players[i].board.events` to `fx` with that board's offset, HUD reads `match.human.board`, test spell/curse buttons grant to the human's board, `Object.assign(window, { match, fx, view })`.
- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npx tsc --noEmit` clean; `npm test` PASS.
- [ ] **Step 3: Verify in the browser** (`spike-fisica` preview): two islands side by side; the fox's tower receives pieces and the DropAI casts its magic; a curse cast with `J` lands on the fox's tower (effects drawn there); the camera zooms out to frame both and follows the taller tower; effects/particles appear at the right island; console has no errors. Screenshot both towers.
- [ ] **Step 4:** Commit `feat: render all boards in one scene with global camera`.

### Task 6: Side progress bar, solo view, end screen, panel controls

**Files:**
- Create: `src/racebar.ts`
- Modify: `src/main.ts`, `src/config.ts`, `index.html`, `src/style.css`, `src/input.ts`

**Interfaces:**
- Consumes: `Match`, `drawHead`, `Params.gemHeight`, `Match.restart`.
- Produces:
  - `export class RaceBar { constructor(root: HTMLElement); update(match: Match, gemHeight: number): void }` — a vertical track on the right edge; one small canvas head per player (drawn once with `drawHead`) positioned at `clamp(towerTop / gemHeight, 0, 1)` of the track height; gem icon at the top; the human's head outlined; hidden in training mode.
  - Solo view: toggled by key `V` and a panel button "Visão solo"; initial value `matchMedia('(pointer: coarse)').matches`.
  - End screen: overlay `#end-screen` with "Vitória!" or "Derrota" (+ winner animal name) and a button "Jogar de novo" → `match.restart()`; shown when `match.state === 'ended'`.
  - Panel (group `'Corrida'`): button "Modo: Corrida/Treino" (toggles, restarts), button "IAs: 1/2/3" (cycles, restarts), slider `gemHeight` (from Task 3). Mode and AI count persisted in params as `raceMode` (1/0) and `aiCount` (1–3).
- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npx tsc --noEmit` clean; `npm test` PASS.
- [ ] **Step 3: Verify in the browser:** heads move up the bar as towers grow; `V` switches between global and solo camera; with `gemHeight` lowered to ~10 a stress tower (⚙ "Torre de teste") reaches the line, pieces stop, the ring fills and the end screen shows "Vitória!" while the fox's tower collapses; "Jogar de novo" restarts; Treino mode hides bar/Gem and plays like before; IAs 2 and 3 show 3 and 4 islands with the camera fitting them; a phone-sized viewport (`resize_window` mobile, landscape) starts in solo view. Console clean.
- [ ] **Step 4:** Commit `feat: race bar, solo view, end screen and race settings`.

---

## Execution notes (after Plan A)

Deferred to Plan B / later (from the final review):
- Victory beam ("raio da Gema") on the winning tower — `victory` MatchEvent is emitted but not yet consumed.
- `shatter()` can leave some rubble on the island (uniform vx); bias |vx| away from 0 if the collapse looks weak.
- 3 AIs at 4:3 viewports: the 44 zoom cap cuts the outer islands (spec stage 7).
- AI lightning flash still whitens the screen in solo view; `gemHeight` slider restarts on every drag tick; `#panel-toggle` keeps focus; solo button clickable in training; race bar reads `clientHeight` every frame; camera pans (not snaps) on mode switch; params storage key bump reset saved tuning.
- Plan B readiness: give controllers read-only match context (`poll(dt, board, ctx)`), `makeAI(index, difficulty)`, make the spell origin headless-safe for simulation worlds, measure per-frame physics cost with 4 boards before adding the AI budget.
