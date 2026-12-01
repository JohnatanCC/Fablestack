# Sons Retrô e Efeitos Visuais (Plano C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add ~30 synthesized retro sound effects tied to game events and the key visual-effect upgrades (victory beam, shockwaves, splash, material dust, sparks, sword trail, channel particles, floating texts).

**Architecture:** New `src/audio/` (engine + recipes + event→sound mapping, pure parts unit-tested) consumed by `main.ts`, which already drains each board's `events` per frame. Visual upgrades extend `src/effects.ts` (particle cap + new effect kinds) and the renderers. A small `src/feedback.ts` holds the pure "Perfeito!"/"Novo recorde!" detectors.

**Tech Stack:** TypeScript, Web Audio API, Canvas 2D, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-sons-efeitos-design.md` (including "Decisões complementares").

## Global Constraints
- Sounds are synthesized (no audio files). One shared `AudioContext`, unlocked on the first click/key.
- At most **12** simultaneous voices; per-sound minimum interval (pouso 60 ms; mover/girar 50 ms; others in the recipe); when full, drop the new sound if its priority is lower than every playing one — priority: victory/defeat (3) > human's own sounds and curses landing on the human (2) > AI sounds (1).
- AI sounds: volume × **0.35** in global view, pan from the island index (left −0.8 … right +0.8); solo view: only events from the human's board + the human's `curseSent` + victory/defeat.
- Sustained sounds (soft-drop hiss, channel tone, storm rain, quake rumble) have explicit stop on pause, restart, tab blur, and when their cause ends. `timeScale` does not change pitch.
- SFX volume (default **0.7**) and SFX mute persist in their own `localStorage` keys; "Valores padrão" does not touch them. Panel: slider "Efeitos" + button "Efeitos: ligados/desligados".
- Particle cap **400** global, oldest evicted first.
- "Perfeito!" (human only): 1 s after a piece is released it is still (speed < 0.06), within 2° of its nearest quarter turn, and every bottom column is supported (surface ≤ 0.15 below). "Novo recorde!" (human only): best height rises ≥ 1 block above the previous record, only from 4 blocks up.
- No changes to physics, rules or AI. Keep the AI bench passing (`npm run bench:ai`).

## Review Focus
- Rapid repeats (auto-repeat move, many simultaneous landings with 3 AIs) must never exceed 12 voices nor play the same sound faster than its interval. (Task 1 test)
- Pausing or restarting must silence sustained sounds immediately; no hiss/tone left running after a restart. (Task 3 browser check + Task 1 test of `stopAll`)
- Solo view must not leak AI landing sounds. (Task 2 test)
- Audio must not throw before the context is unlocked (events fired before the first click are simply ignored). (Task 1 test with no AudioContext)
- Particle cap holds even during victory shatter with 4 boards. (Task 4 test)

---

### Task 1: Audio engine, recipes, voice gate
**Files:** Create `src/audio/sfx.ts`, `src/audio/recipes.ts`; Test `tests/audio/sfx.test.ts`
**Interfaces (produces):**
- `recipes.ts`: `export type SfxName = 'move'|'rotate'|'softDrop'|'land'|'hit'|'lost'|'crumble'|'spellReady'|'curseReady'|'castAir'|'castEarth'|'castWater'|'castFire'|'bubblePop'|'curseLightning'|'curseQuake'|'curseSoap'|'curseFireball'|'curseCloud'|'curseWeed'|'curseStorm'|'curseMeteor'|'explode'|'channel'|'victory'|'defeat'|'click'`; `export interface Recipe { wave: 'square'|'triangle'|'sawtooth'|'sine'|'noise'; f0: number; f1?: number; dur: number; attack?: number; decay?: number; vib?: { rate: number; depth: number }; arp?: number[]; vol: number; minInterval: number; sustained?: boolean }`; `export const RECIPES: Record<SfxName, Recipe>` (values left to the builder, tuned by ear; arcane = same recipe + `arcane` flag in `play` raising an octave and adding a short arp).
- `sfx.ts`: `export class VoiceGate { constructor(max = 12, now: () => number); tryAcquire(name: SfxName, priority: number, minInterval: number): boolean; release(id): void; get active(): number }` (pure, clock injected); `export class Sfx { constructor(opts?: { ctxFactory?: () => AudioContext | null }); unlock(): void; play(name: SfxName, o?: { intensity?: number; pan?: number; priority?: number; arcane?: boolean }): void; startLoop(name: SfxName, key: string, o?): void; setLoopParam(key: string, value: number): void; stopLoop(key: string): void; stopAll(): void; volume: number; muted: boolean; }` — volume/mute persisted (`fablestack-sfx-volume`, `fablestack-sfx-muted`); before `unlock()` (or with no AudioContext available) every call is a no-op.
- [ ] Tests first: VoiceGate caps at 12; drops a lower-priority sound when full but accepts a higher-priority one; enforces `minInterval` per name with a fake clock; `Sfx` with `ctxFactory: () => null` never throws on play/startLoop/stopAll; every `SfxName` has a recipe.
- [ ] Implement; `npm test` + `npx tsc --noEmit` pass. Commit `feat(audio): synthesized retro SFX engine`.

### Task 1b: Performance pass (added at the player's request)
Measured baseline (headless Chrome, 1280×720 @2× → 2560×1440 canvas, race with 3 AIs + 4-crate towers): frame avg 19.6 ms (51 fps), p95 33.3 ms; per frame ≈ 30 ms GPU (canvas raster), 10.5 ms JS (`FireAnimationFrame`), ≈ 1.5 ms style/layout/paint; forced reflows 73 ms over 7 s — `racebar.update` (reads `clientHeight` every frame, 63 ms) and `render` (10 ms).
**Files:** Modify `src/main.ts`, `src/render.ts`, `src/renderBoard.ts`, `src/racebar.ts`, `src/effects.ts`, `src/style.css`, `src/config.ts` (if a quality setting is added)
- Canvas resolution: cap the backing store (e.g. device pixel ratio capped so the canvas has at most ~2.1 M pixels) and add an **adaptive render scale**: if the average frame time over the last ~2 s exceeds 18 ms, lower the scale in steps (down to 0.6); raise it back when there is headroom. Pixel mode keeps its fixed low-res path.
- Cache static layers: sky gradient (and any background that only depends on size/camera band) drawn once into an offscreen canvas per resize; avoid `createLinearGradient`, `setLineDash` and string colour building in the per-frame path where a cached value works.
- No forced reflows: race bar caches its track height on resize (no `clientHeight` per frame); find and remove the layout read inside `render` (trace: render.ts ~line 21).
- DOM/HUD: update text only when the value changes and at most ~10 times per second; badge/race-bar positions via `transform` only.
- CSS: no continuously animated `box-shadow`/filters; infinite animations only on `transform`/`opacity` with `will-change` where useful; pause decorative animations when not visible.
- Particles: draw with `globalAlpha` + cached `fillStyle` per colour instead of building `rgba()` strings per particle; prefer `fillRect` for small particles.
**Targets (same measurement setup, measured before/after and recorded):** frame avg ≤ 16.7 ms and p95 ≤ 20 ms; GPU time per frame reduced ≥ 40%; zero forced reflows from game code in a 5 s trace; visuals unchanged except resolution scaling (screenshots before/after). `npm test`, `npx tsc --noEmit` and `npm run bench:ai` still pass.
- [ ] Measure baseline with the provided script (controller supplies it), implement, re-measure, screenshots, commit `perf: canvas resolution cap, adaptive scale, cached layers, no forced reflows`.

### Task 2: Event → sound mapping and the `lost` event
**Files:** Create `src/audio/sfxMap.ts`; Modify `src/board.ts` (push `{ type: 'lost'; x: number; y: number }` when a placed or active piece is removed below `LOST_Y`); Test `tests/audio/sfxMap.test.ts`
**Interfaces (produces):** `export interface Cue { name: SfxName; intensity: number; pan: number; priority: number; arcane?: boolean }`; `export function cuesFor(ev: GameEvent, who: { human: boolean; solo: boolean; pan: number }): Cue[]` — rules from the spec table (land intensity = event strength; cast → castAir/Earth/Water/Fire with `arcane`; `curseCast` (not blocked) → the curse's sound by element/arcane on the victim's board; blocked → bubblePop; `curseSent` → curseReady-style whoosh for the caster; `spellReady` → spellReady or curseReady; `explode`/`meteorHit`/`lightning`/`crumble`/`lost`/`bubblePop` accordingly); AI cues: volume handled by caller via `intensity × 0.35` in global view; solo + not human → `[]` (except none). Also `export function panForIsland(index: number, count: number): number`.
- [ ] Tests first: land strength → intensity; arcane flag; solo filters AI events; human cues priority 2, AI 1; blocked curse → bubblePop; every GameEvent type is handled (no throw); `lost` event emitted by Board when a piece falls below LOST_Y (board test).
- [ ] Implement; tests + tsc pass. Commit `feat(audio): event-to-sound mapping and lost event`.

### Task 3: Wire sounds into the game
**Files:** Modify `src/main.ts`, `src/input.ts` (expose last-frame input pulses for the human: moved/rotated/softDrop held), `index.html`, `src/style.css`
- Consume cues for each board's events (pan via `panForIsland`, AI intensity × 0.35 in global view); human input sounds (move/rotate pulses, softDrop loop while held and active piece exists); channel tone loop for any player with `channel > 0` (pitch rises with `channel / CHANNEL_TIME`), storm/quake loops while those curses are active on the human board (or any board in global view at AI volume); victory/defeat jingle on the `victory` MatchEvent (human winner → victory, else defeat); click on panel buttons; `stopAll()` on pause, restart and `visibilitychange` hidden.
- Panel: slider "Efeitos" (0–1) + button "Efeitos: ligados/desligados" (persisted via Sfx).
- [ ] Verify: `npx tsc --noEmit`, `npm test`; browser: expose `sfx` on `window` for debugging, step a match (paused, manual steps with a debug counter of `play` calls) and confirm cues fire for landing, curse, victory and that solo view silences AI landings; restart stops loops. Commit `feat(audio): wire SFX into the game`.

### Task 4: Particle cap, shockwaves, splash, material dust, sparks
**Files:** Modify `src/effects.ts`, `src/renderBoard.ts` (if a new draw pass is needed), `src/main.ts` (feed `lost` events); Test `tests/effects.test.ts`
**Interfaces:** `Effects` keeps a global cap of 400 particles (oldest evicted); new `rings: { x; y; r; max; life }[]` drawn as expanding circles for `explode`, `meteorHit`, `lightning`; `lost` → splash (blue droplets + white foam at sea level near the island edge); `land` dust colored by material: wood pieces (`crate`, `bridge`, `lamp`, `banner`) brown chips, others grey stone dust (material from `def.art`, carried on the `land` event's bodies); `hit` → bright sparks.
- [ ] Tests first (Effects is DOM-free except draw): cap never exceeds 400 after 10 explosions + 50 landings; oldest evicted; ring created on explode and removed after its life; material classification function `materialOf(art)`.
- [ ] Implement; tests + tsc; browser screenshots of an explosion ring and a sea splash. Commit `feat(fx): particle cap, shockwaves, splash, material dust and sparks`.

### Task 5: Victory beam, dramatic shatter, sword trail, channel particles
**Files:** Modify `src/effects.ts`, `src/render.ts`/`src/renderBoard.ts`, `src/knight.ts`, `src/main.ts`
- Victory: on `victory` MatchEvent draw a vertical light beam from the Gem down to the winner's tower top for ~1.5 s, flash, and a burst at each loser tower (more particles + stronger shake, respecting the cap).
- Sword trail: while a knight's `castT > 0`, leave fading arc particles of the cast color along the sword tip path.
- Enchanted active piece: small rising sparkles of the element color.
- Channel: while `channel > 0`, particles rise from the tower top toward the Gem (rate ∝ channel).
- [ ] Verify tsc/tests; browser screenshots: beam at victory (lower `gemHeight` to ~10 + stress tower), sword trail mid-cast, channel particles. Commit `feat(fx): victory beam, sword trail and channel particles`.

### Task 6: "Perfeito!" and "Novo recorde!"
**Files:** Create `src/feedback.ts`; Modify `src/main.ts`, `src/render.ts` (floating text pass); Test `tests/feedback.test.ts`
**Interfaces:** `export function isPerfect(board: Board, body: Body): boolean` (criteria in Global Constraints, using the same support probe idea as the AI candidates — reuse `columnSurface`-style raycasts from `src/ai/candidates.ts` via an exported helper if needed); `export class RecordTracker { constructor(minHeight = 4, step = 1); update(top: number): boolean /* true when a new record should be announced */ }`; floating texts `{ text, x, y, life }` drawn rising and fading near the human's tower; only the human board triggers them.
- [ ] Tests first: flat crate on crate → perfect; overhanging/tilted → not perfect; RecordTracker fires at 4, 5, 6… not at 3 and not twice for the same height.
- [ ] Implement; tests + tsc; browser check (screenshot of a "Perfeito!"). Commit `feat(fx): Perfeito! and Novo recorde! floating texts`.

### Task 7: Final verification
- [ ] `npm test`, `npx tsc --noEmit`, `npm run bench:ai` (must still pass), browser: full race 1v1 to victory with sound counters, pixel mode screenshot, no console errors. Record results.
