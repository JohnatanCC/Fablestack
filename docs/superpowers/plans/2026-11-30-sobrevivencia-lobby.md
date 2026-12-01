# Sobrevivência, regras por modo e lobby — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar o modo Sobrevivência (relógio, pilha, vidas, caverna), separar as regras de cada modo em módulos próprios e abrir o jogo num lobby simples.

**Architecture:** `Match` fica só com o que é comum (jogadores, rodízio das IAs, relógio de magias, eventos) e delega o resto a um objeto `ModeRules` em `src/modes/` (`race.ts`, `training.ts`, `survival.ts`). O tabuleiro ganha só ganchos genéricos (limite de peças, aviso de peça perdida, magia de Vida); o desenho escolhe céu+mar ou caverna+espinhos pelo `theme` das regras. O lobby é HTML por cima do canvas, com a escolha guardada em `localStorage`.

**Tech Stack:** TypeScript, Vite, Planck.js, Canvas 2D, Vitest, `vite-node` (bancada `npm run bench:ai`), Web Audio.

**Spec:** `docs/superpowers/specs/2026-11-30-sobrevivencia-lobby-design.md` (ler antes de qualquer tarefa; é a autoridade).

Todos os caminhos de código abaixo são relativos a `spike-fisica/`. Comandos rodam em `spike-fisica/`.

## Global Constraints

- Relógio **2:30** (150 s), pilha de **66** peças por jogador, **3** vidas, **1,5 s** de invulnerabilidade, contagem de **3 s** ao terminar a pilha.
- Magia de Vida: só entra no sorteio de quem tem menos de 3 vidas. Normal = +1 vida (máx. 3). Arcana = +1 vida e **3 s** de invulnerabilidade. Cor verde-coração.
- A peça que cai no buraco **gasta da pilha** (não volta para as 66), com ou sem invulnerabilidade.
- A **Corrida não pode mudar de comportamento**: `npm run bench:ai strength` tem de imprimir exatamente as mesmas linhas de vencedor/topo/perdidas/colocadas antes e depois das tarefas 1–4, e todos os testes atuais passam sem mudar valores.
- Desempenho: nada de gradiente ou `save/restore` novo por quadro no fundo; camadas estáticas em cache (como `skyStrip`). p95 ≈ 17 ms na medição de sempre (1280×720@2, 3 IAs).
- Do lobby à partida: no máximo 2 cliques/toques ("Jogar" com a última escolha lembrada).
- Textos da interface em português (pt-BR); comentários de código em português, como o resto do projeto.
- Todo commit termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Jogar de novo / Menu no meio da partida** (durante uma contagem de 3 s, com alguém eliminado, ou com invulnerabilidade ativa): tudo volta ao começo — 3 vidas, 2:30, 66 na pilha, nenhum tabuleiro congelado. Teste na Tarefa 3.
2. **Duas peças caindo no mesmo passo** (terremoto, meteoro): só 1 vida perdida, porque a primeira já liga a invulnerabilidade. Teste na Tarefa 3.
3. **Sabão no fim da pilha**: a peça de sabão devolvida ainda tem de nascer depois da 66ª, e a contagem só começa quando não há peça ativa nem sabão na fila. Teste na Tarefa 2.
4. **Pausa, ⚙, lobby aberto ou aba escondida**: o relógio de 2:30 não anda (ele só avança dentro de `match.step`, e `main` não chama `step` nesses casos). Teste na Tarefa 3 (relógio só muda com `step`) e verificação no navegador na Tarefa 8.
5. **Peças de pé com feitiços**: Água arcana conta como 1; peça destruída pelo fogo/raio não tira vida e sai da contagem; ilhas flutuantes da Terra arcana não contam. Teste na Tarefa 2.

---

### Task 1: Regras por modo (Corrida e Treino), sem mudar comportamento

**Files:**
- Create: `src/modes/types.ts`, `src/modes/race.ts`, `src/modes/training.ts`, `src/modes/index.ts`
- Modify: `src/match.ts`, `src/main.ts` (só o tratamento de eventos de fim), `src/render.ts` (`isRace`)
- Test: `tests/modes.test.ts` (novo); `tests/match.test.ts` e `tests/camera.test.ts` passam sem mudança

**Interfaces:**
- Produces (`src/modes/types.ts`):
  ```ts
  export type GameMode = 'race' | 'training' | 'survival';
  export type Theme = 'sky' | 'cave';
  export type EndReason = 'gem' | 'pile' | 'lastStanding' | 'time' | 'eliminated';
  /** winner null = empate (ou ninguém) */
  export interface MatchResult { winner: number | null; reason: EndReason; detail?: string }
  export interface ModeRules {
    readonly id: GameMode;
    readonly theme: Theme;
    /** quantos jogadores a partida tem */
    playerCount(aiCount: 1 | 2 | 3): number;
    /** altura da Gema que as IAs enxergam (Infinity = modo sem Gema) */
    gemHeight(p: Params): number;
    /** pesos da avaliação da IA neste modo (undefined = DEFAULT_WEIGHTS) */
    readonly aiWeights?: Weights;
    /** chamado depois de criar os jogadores (e a cada restart) */
    setup(match: Match): void;
    /** depois de todos os tabuleiros darem o passo; encerra com match.end(...) */
    step(match: Match, dt: number): void;
    /** tabuleiro parado: não roda física nem lê controle */
    frozen(pl: Player): boolean;
    /** recebe feitiço/maldição no relógio global */
    receivesMagic(pl: Player): boolean;
    /** feitiço escolhido pela regra; undefined = sorteio normal de Spells.grant() */
    pickSpell(match: Match, pl: Player): Spell | undefined;
    curseTarget(match: Match, from: Player): Player | null;
  }
  ```
- Produces (`src/modes/index.ts`): `export function rulesFor(mode: GameMode): ModeRules` (instância nova a cada chamada).
- Produces (`src/match.ts`):
  - `MatchConfig.mode: GameMode`.
  - `match.rules: ModeRules` (recriado em `restart`).
  - `match.result: MatchResult | null`.
  - `match.end(result: MatchResult): void`: põe `state = 'ended'`, `winner = result.winner === null ? null : players[result.winner]`, guarda `result` e empurra `{ type: 'ended', result }`.
  - `MatchEvent = { type: 'victory'; winner: number } | { type: 'ended'; result: MatchResult }`. A Corrida continua empurrando `'victory'` antes de chamar `end`.
  - `match.theme: Theme` (getter de `rules.theme`). `curseTarget(from)` continua público e delega para `rules.curseTarget`.
- Consumes: nada de tarefas anteriores.

- [ ] **Step 1: Grave a referência da Corrida antes de mexer**

Run: `npm run bench:ai strength > <workspace>/bench-before.txt` (o workspace é o diretório do ledger do SDD).
Expected: termina com `hard venceu .../5 ... OK`.

- [ ] **Step 2: Escreva os testes que falham** (`tests/modes.test.ts`)

```ts
it('rulesFor devolve o modo pedido', () => {
  expect(rulesFor('race').id).toBe('race');
  expect(rulesFor('training').id).toBe('training');
  expect(rulesFor('race').theme).toBe('sky');
});
it('treino tem 1 jogador e mira a própria torre', () => {
  const m = mk({ mode: 'training', aiCount: 3, difficulty: 'normal' });
  expect(m.players.length).toBe(1);
  expect(m.curseTarget(m.players[0])).toBe(m.players[0]);
});
it('corrida encerra com result gem e evento ended', () => {
  // mesma montagem do teste 'channel fills while stable and wins' de match.test.ts
  // ...
  expect(m.result).toEqual({ winner: 1, reason: 'gem' });
  expect(m.events).toContainEqual({ type: 'ended', result: { winner: 1, reason: 'gem' } });
});
```

- [ ] **Step 3: Rode e veja falhar**

Run: `npx vitest run tests/modes.test.ts`. Expected: FAIL (módulo não existe).

- [ ] **Step 4: Implemente**

- Mova a Gema, a canalização, o desmoronamento e o alvo "torre mais alta" para `RaceRules`. Mova a regra do Treino (1 jogador, maldição na própria torre, nunca termina) para `TrainingRules`.
- `Match.step`:
  - Passa `ctx.gemHeight = rules.gemHeight(p)`.
  - Pula `board.step` e `poll` de quem está `frozen`.
  - Só dá magia a quem `receivesMagic`, usando `grant(rules.pickSpell(this, pl))`.
  - Nas regras atuais, `pickSpell` devolve `undefined`, então o sorteio continua o mesmo.
- `onCurseCast` é ligado em `setup`: a Corrida liga para `curseTarget`, e o Treino deixa o padrão do Board.
- Mantenha exatamente a ordem atual: boards → `rules.step` (Gema) → relógio de magias.
- Em `main.handleMatchEvents`:
  - `'victory'` dispara só `fx.victory`.
  - `'ended'` faz `stopSfx()` e toca `victory`/`defeat`, conforme o vencedor seja o humano. Com `winner: null`, toca `defeat`.
- `isRace` continua igual (`match.mode === 'race'`).

- [ ] **Step 5: Rode tudo**

Run: `npm run check && npm test`. Expected: todos passam, incluindo os 17 de `match.test.ts` sem alteração.

- [ ] **Step 6: Confirme a Corrida idêntica**

Run: `npm run bench:ai strength > <workspace>/bench-after.txt`. Depois compare só as linhas `semente`, tirando os trechos `lat p50 ... ms` (que medem relógio): `diff <(grep semente before | sed 's/lat p50 [0-9]* ms//g') <(… after …)`.
Expected: diff vazio.

- [ ] **Step 7: Commit** — `refactor: regras de cada modo em src/modes (Corrida e Treino)`

---

### Task 2: Ganchos do tabuleiro (pilha, peça perdida, peças de pé, magia de Vida)

**Files:**
- Modify: `src/board.ts`, `src/spells.ts`, `src/effects.ts`, `src/main.ts` (badge/castColor), `src/audio/sfxMap.ts`, `src/ai/spellBrain.ts`, `src/style.css` (ícone `.ic-life`)
- Test: `tests/board.test.ts`, `tests/rules.test.ts`

**Interfaces:**
- Produces (`src/board.ts`):
  - `spawnLimit = Infinity`.
  - `spawnCount = 0`: peças tiradas do saco por `spawn()`. Sabão devolvido não conta. Zera em `reset()`.
  - `step` só chama `spawn()` se `spawnCount < spawnLimit || curses.returnQueue.length > 0`.
  - `get pileDone(): boolean`: `spawnCount >= spawnLimit && !active && curses.returnQueue.length === 0`.
  - `onLost: (x: number, y: number) => void = () => {}`: chamado junto de **cada** evento `lost`, seja de peça colocada ou da peça ativa, inclusive sabão.
  - `discardActive(): void`: destrói a peça ativa sem evento e sem `lost++`.
  - `standingPieces(): number`. Conta:
    - corpos em `placed` com `kind === 'piece'` cujo `def !== WATER_CELL`;
    - mais o número de grupos distintos de células de água ainda em `placed`.
  - `onLifeSpell: (arcane: boolean) => void = () => {}`.
- Produces (`src/board.ts` `PieceData`): `group?: number`. `liquefy` dá um número novo, por chamada, a todas as células que cria.
- Produces (`src/spells.ts`):
  - `export type SpellElement = Element | 'life'`.
  - `Spell.element: SpellElement`.
  - `ELEMENT_COLOR` e `ELEMENT_NAME` viram `Record<SpellElement, string>` com `life: '#4ee07a'` e `'Vida'`.
  - `ELEMENTS` continua só com os 4 elementos, então o sorteio não muda.
  - `Spells.cast()` com `life` chama `g.onLifeSpell(arcane)` e empurra o evento `cast` normal.
- Os `Record<Element, …>` das maldições não mudam. Onde o TS reclamar de `'life'`:
  - `sfxMap` toca `'lifeGained'`. Crie a receita nesta tarefa: arpejo maior agudo, curto, `square`.
  - `spellBrain` lança Vida sempre.
  - `effects` usa a cor de Vida.
  - O badge usa a classe `ic-life`: um coração verde no CSS, no mesmo estilo dos outros ícones.

- [ ] **Step 1: Testes que falham**

```ts
it('spawnLimit para de tirar peças do saco', () => {
  const b = new Board({ ...DEFAULTS }); b.spawnLimit = 2;
  // passos até 2 peças soltas na ilha (EMPTY_INPUT, peças caem sozinhas)
  expect(b.spawnCount).toBe(2); expect(b.active).toBeNull(); expect(b.pileDone).toBe(true);
});
it('sabão devolvido nasce mesmo depois do limite e segura pileDone', () => {
  const b = new Board({ ...DEFAULTS }); b.spawnLimit = 0; b.curses.returnQueue.push(PIECES[0]);
  expect(b.pileDone).toBe(false); /* passos */ expect(b.active).not.toBeNull();
});
it('onLost é chamado para a peça ativa que cai fora da ilha', () => { /* placeTestPiece em x = 12, passos, conta chamadas = 1 */ });
it('peças de pé: Água arcana conta 1, ilha flutuante 0, peça destruída sai', () => {
  // drop O, drop I com enchant 'water' (liquefaz) → standingPieces() === 2
  // removePiece(primeira) → 1
});
it('magia de Vida chama onLifeSpell com arcane', () => {
  const b = new Board({ ...DEFAULTS }); const got: boolean[] = [];
  b.onLifeSpell = (a) => got.push(a); b.spells.grant({ element: 'life', arcane: true }); b.castMagic();
  expect(got).toEqual([true]);
});
```

- [ ] **Step 2: Rode e veja falhar** — `npx vitest run tests/board.test.ts tests/rules.test.ts` → FAIL.
- [ ] **Step 3: Implemente** as interfaces acima.
- [ ] **Step 4: Rode** `npm run check && npm test` → tudo passa. Rode `npm run bench:ai strength` e compare com `bench-before.txt` como na Tarefa 1, Step 6 → diff vazio.
- [ ] **Step 5: Commit** — `feat: ganchos do tabuleiro para pilha, peça perdida e magia de Vida`

---

### Task 3: Regras da Sobrevivência

**Files:**
- Create: `src/modes/survival.ts`
- Modify: `src/modes/index.ts`, `src/match.ts` (evento novo e o getter `survival`)
- Test: `tests/survival.test.ts`

**Interfaces:**
- Consumes: `ModeRules`, `match.end`, `Board.spawnLimit/pileDone/onLost/discardActive/standingPieces/onLifeSpell` (Tarefas 1–2).
- Produces (`src/modes/survival.ts`):
  ```ts
  export const SURVIVAL_TIME = 150, SURVIVAL_PILE = 66, MAX_LIVES = 3,
    INVULN_TIME = 1.5, ARCANE_LIFE_INVULN = 3, FINISH_COUNTDOWN = 3, LIFE_SPELL_CHANCE = 0.2;
  export interface SurvivorState { lives: number; invuln: number; eliminated: boolean;
    /** segundos restantes da contagem de 3 s (null = não começou) */ countdown: number | null }
  export class SurvivalRules implements ModeRules {
    id: 'survival'; theme: 'cave'; aiWeights: Weights;
    timeLeft: number;
    states: SurvivorState[];
    // ...
  }
  ```
- Produces (`src/match.ts`): `MatchEvent` ganha:
  - `{ type: 'lifeLost'; player: number; x: number; y: number }`;
  - `{ type: 'lifeGained'; player: number }`;
  - `{ type: 'countdown'; player: number; n: 3 | 2 | 1 }`;
  - `{ type: 'eliminated'; player: number }`.

  Também ganha `get survival(): SurvivalRules | null`.
- Regras (todas do spec; **ordem dentro de `step`**):
  1. `timeLeft -= dt` e baixa `invuln` de cada jogador.
  2. Contagens: a de quem tem `pileDone`, está vivo e ainda não contava começa em 3. As que já andavam descem `dt` e empurram um evento `countdown` ao cruzar 3, 2 e 1. Ao chegar a 0, a partida acaba: `end({ winner, reason: 'pile' })`. Se duas chegam a 0 no mesmo passo, vence quem tem mais peças de pé.
  3. Eliminação: quem foi eliminado neste passo (via `onLost`) tem a peça ativa descartada e passa a `frozen`.
     - Se todos os vivos foram eliminados no mesmo passo, vence quem tem mais peças de pé entre eles, ou empate: `reason: 'eliminated'`, `winner` ou `null`.
     - Senão, se o humano foi eliminado: `end({ winner: null, reason: 'eliminated' })` e o fim mostra "Derrota".
     - Senão, se sobrou 1 vivo: `end({ winner, reason: 'lastStanding' })`.
  4. `timeLeft <= 0`: vence quem tem mais peças de pé entre os vivos; empate → mais vidas; empate de novo → `winner: null`. Usa `reason: 'time'` e `detail` com o placar, ex. `"31 × 27"`. O relógio vence uma contagem que ainda está rodando.
- `onLost` de cada tabuleiro (ligado em `setup`):
  - Com `invuln > 0` ou já eliminado: não faz nada.
  - Senão: `lives--`, `invuln = 1.5`, evento `lifeLost`.
  - Com `lives === 0`, marca `eliminated` e empurra o evento `eliminated`. A eliminação é aplicada no passo 3.
- `onLifeSpell`:
  - `lives = min(3, lives + 1)` e evento `lifeGained`.
  - Arcana: além disso, `invuln = max(invuln, 3)`.
- Outros métodos de `SurvivalRules`:
  - `pickSpell`:
    - Se `lives < 3` e `board.rng() < 0.2`: devolve `{ element: 'life', arcane: board.rng() < p.arcaneChance }`.
    - Senão: `undefined`.
  - `curseTarget`: o outro jogador vivo com mais `standingPieces()`; nenhum → `null`, e a maldição se perde.
  - `receivesMagic` e `frozen` dependem de `eliminated`.
  - `gemHeight` = `Infinity`.
  - `setup` põe `spawnLimit = 66` em cada tabuleiro.

- [ ] **Step 1: Testes que falham** (`tests/survival.test.ts`)

Monte com `mk({ mode: 'survival', aiCount: 2, difficulty: 'normal' })` e controladores parados, e chame `board.onLost(0, -13)` direto para simular quedas.

```ts
it('começa com 2:30, 3 vidas, pilha 66, tema caverna', ...)           // timeLeft 150, states[i].lives 3, board.spawnLimit 66, m.theme 'cave'
it('perder vida liga 1,5 s de invulnerabilidade', ...)                // onLost ×2 no mesmo passo → lives 2; após 1.5 s, onLost → lives 1
it('3 vidas perdidas → eliminado, congelado e sem magia', ...)        // frozen true, receivesMagic false, board.active null
it('humano eliminado encerra com derrota', ...)                       // result { winner: null, reason: 'eliminated' }
it('último de pé vence na hora', ...)                                 // elimina IAs 1 e 2 → result { winner: 0, reason: 'lastStanding' }
it('pilha terminada + 3 s vivo vence; contagem emite 3,2,1', ...)     // força pileDone (spawnLimit = 0 e sem ativa) → 3 eventos countdown, result reason 'pile'
it('fim do tempo: mais peças de pé; empate → mais vidas; senão empate', ...)
it('relógio só anda com step', ...)                                   // timeLeft muda só por step(dt)
it('Vida só no sorteio de quem perdeu vida; arcana dá 3 s', ...)      // rng forçado: pickSpell undefined com 3 vidas
it('maldição mira o vivo com mais peças de pé', ...)
it('restart no meio da contagem zera tudo', ...)                      // 3 vidas, 150 s, spawnLimit 66, ninguém frozen, result null
```

- [ ] **Step 2: Rode e veja falhar** — `npx vitest run tests/survival.test.ts` → FAIL.
- [ ] **Step 3: Implemente** `SurvivalRules` e registre-o em `rulesFor`.
- [ ] **Step 4: Rode** `npm run check && npm test` → tudo passa.
- [ ] **Step 5: Commit** — `feat: regras do modo Sobrevivência`

---

### Task 4: IA da Sobrevivência

**Files:**
- Modify: `src/controllers.ts`, `src/match.ts`, `src/ai/aiController.ts`, `src/ai/planner.ts`, `src/ai/evaluate.ts`, `scripts/bench-ai.ts`
- Test: `tests/ai/evaluate.test.ts` ou um arquivo novo `tests/ai/survivalWeights.test.ts`

**Interfaces:**
- Consumes: `ModeRules.aiWeights`, `ModeRules.gemHeight` (Tarefa 1), `SurvivalRules` (Tarefa 3).
- Produces:
  - `MatchView.weights?: Weights`; `Match.step` o preenche com `rules.aiWeights`.
  - `Planner.start(board, def, opts, n, gemHeight, weights = DEFAULT_WEIGHTS)` passa os pesos a `score`.
  - `evaluate.ts`: `export const SAFE_WEIGHTS: Weights`. Ponto de partida, a calibrar na bancada: `{ height: 0.05, lost: 40, tilt: 6, residual: 3, roughness: 0.5, holes: 1.0, support: 1.5, gem: 0 }`.
  - `SurvivalRules.aiWeights = SAFE_WEIGHTS`.
- Bancada: nova parte `npm run bench:ai survival`. São 5 sementes, `hard` contra `easy`, com 2:30 de Sobrevivência, orçamento por passos e determinística. Para cada semente imprime:
  - quem venceu e o motivo;
  - vidas perdidas e peças de pé de cada lado.

  Alvos:
  - o `hard` perde em média **≤ 1 vida** por partida;
  - o `hard` é eliminado em **≤ 1 de 5**;
  - o `hard` é eliminado no máximo tantas vezes quanto o `easy`.

  A parte `strength` não muda.

- [ ] **Step 1: Teste que falha** — `score` com `SAFE_WEIGHTS` prefere um resultado baixo e estável a um mais alto que perdeu uma peça:

```ts
const safe = { ...base, heightGain: 1, lost: 0 }, tall = { ...base, heightGain: 4, lost: 1 };
expect(score(safe, Infinity, SAFE_WEIGHTS)).toBeGreaterThan(score(tall, Infinity, SAFE_WEIGHTS));
```
E um teste de `Match`: na Sobrevivência, o `ctx` recebido pelo controlador tem `weights === SAFE_WEIGHTS` e `gemHeight === Infinity`; na Corrida, `weights` é `undefined`.

- [ ] **Step 2: Rode e veja falhar.**
- [ ] **Step 3: Implemente**. Ajuste `SAFE_WEIGHTS` até a bancada `survival` bater os alvos. Anote no comentário do `SAFE_WEIGHTS` o resultado da bancada, como já é feito em `DEFAULT_WEIGHTS`.
- [ ] **Step 4: Rode** `npm run check && npm test && npm run bench:ai survival`. Compare `npm run bench:ai strength` com `bench-before.txt` como na Tarefa 1 → diff vazio.
- [ ] **Step 5: Commit** — `feat: IA segura para a Sobrevivência + bancada`

---

### Task 5: Cenário da caverna

**Files:**
- Create: `src/cave.ts`
- Modify: `src/render.ts`, `src/renderBoard.ts`, `src/effects.ts`, `src/main.ts` (passa o tema a `fx`)
- Test: `tests/effects.test.ts`

**Interfaces:**
- Consumes: `match.theme` (Tarefa 1).
- Produces:
  - `src/cave.ts`:
    - `caveBackdrop(w: number, h: number): HTMLCanvasElement`, em cache por tamanho como o `skyStrip`. Leva o gradiente marrom-arroxeado escuro e as estalactites em camadas no alto.
    - `drawPit(ctx, w, h, toX, toY, ppu, time)`: preenchimento escuro abaixo de `y = -1.4` (onde hoje fica a água) e espinhos de pedra apontando para cima. A forma dos espinhos é fixa por coluna de mundo, para não tremer com a câmera.
    - `drawTorches(...)`: algumas tochas ou cristais com brilho suave, sem gradiente novo por quadro (sprite de brilho em cache).
  - `render()`:
    - Com `match.theme === 'cave'`, troca o céu e a água por `caveBackdrop` + `drawPit`.
    - As linhas de altura continuam, mais discretas.
  - `drawBoard(..., theme)`: no tema `'cave'`, a ilha é uma plataforma de pedra (cinza-pedra com borda clara no lugar da grama). As peças não mudam de cor.
  - `Effects.theme: Theme = 'sky'`:
    - No tema `'cave'`, o evento `lost` gera poeira de pedra no lugar do splash.
    - Também liga `fx.redFlash` (0→1, cai em ~0,25 s). O `render` desenha esse clarão como o `fx.flash` atual, em vermelho e mais fraco.
    - O limite de 400 partículas continua valendo.
- Legibilidade: as peças e o cavaleiro mantêm o contraste de hoje. A caverna escurece só o fundo.

- [ ] **Step 1: Teste que falha** (`tests/effects.test.ts`):
  - com `fx.theme = 'cave'`, `handle({ type: 'lost', x: 0, y: -13 }, 0, 1)` não cria partículas de água (use a mesma inspeção que os testes de splash já usam) e deixa `redFlash > 0`;
  - com `'sky'`, continua o splash de hoje.
- [ ] **Step 2: Rode e veja falhar.**
- [ ] **Step 3: Implemente.**
- [ ] **Step 4: Rode** `npm run check && npm test`. No navegador (`preview_start` com "spike-fisica"), abra uma Sobrevivência pelo console com `match.restart({ mode: 'survival', aiCount: 2, difficulty: 'normal' })` e tire prints: modo normal, modo pixel e uma peça caindo no buraco. Confira que não há erros no console.
- [ ] **Step 5: Commit** — `feat: cenário da caverna com buraco de espinhos`

---

### Task 6: Interface, sons e música da Sobrevivência

**Files:**
- Create: `src/survivalHud.ts`
- Modify: `index.html`, `src/style.css`, `src/main.ts`, `src/render.ts`, `src/knight.ts`, `src/audio/recipes.ts`, `src/music.ts` (se precisar), `src/racebar.ts` (escondida fora da Corrida)
- Test: `tests/survivalHud.test.ts`, `tests/music.test.ts`

**Interfaces:**
- Consumes: `match.survival`, `SurvivorState`, os eventos `lifeLost/lifeGained/countdown/eliminated/ended` e `MatchResult` (Tarefas 1 e 3).
- Produces (`src/survivalHud.ts`):
  - `formatClock(s: number): string`: `150 → '2:30'`, `9.2 → '0:10'` (arredonda para cima), `0 → '0:00'`.
  - `hearts(lives: number): string`: `'♥♥♡'` para 2.
  - `cardLine(standing: number, pile: number): string`: `'23 de pé · 41 na pilha'`.
  - `endText(result: MatchResult, match: Match): { title: string; sub: string }`:
    - Títulos: `'Vitória!'`, `'Derrota'` ou `'Empate!'`.
    - Subtítulos para o humano: `'Você terminou a pilha'`, `'Último de pé'`, `'Mais peças de pé: 31 × 27'`, `'Você perdeu as 3 vidas'`.
    - Quando uma IA vence: o nome do animal, como a Corrida faz hoje (por exemplo, `'a raposa terminou a pilha'`).
    - A Corrida passa a usar esta mesma função, mantendo os textos atuais dela.
  - `class SurvivalHud { constructor(root: HTMLElement); update(match: Match): void }`:
    - Mostra o relógio no topo, ao centro, piscando em vermelho nos últimos 10 s (classe CSS, sem JS por quadro).
    - Mostra um cartão por jogador, com a cabeça do animal (via `drawHead`, como a `RaceBar`), os corações e a `cardLine`. O cartão do humano é maior.
    - Fica escondido fora da Sobrevivência.
    - Só escreve no DOM o que mudou e roda no ritmo do HUD (100 ms).
- No canvas:
  - Números grandes `3 · 2 · 1` sobre a ilha de quem está em contagem.
  - Ilha e cavaleiro piscam enquanto `invuln > 0`.
  - O cavaleiro fica cinza quando `eliminated`: `KnightState.grey?: boolean` em `drawKnight`, com a cor em cache.
- No `main`:
  - `lifeLost`: texto flutuante `'-1 ♥'` sobre a ilha, em vermelho.
  - `lifeGained`: `'+1 ♥'`, em verde.
  - Sons: receitas novas `lifeLost` (descida grave) e `countdownTick` (bipe curto), mais a `lifeGained` da Tarefa 2.
  - Música: `intense = timeLeft <= 30 || lives do humano === 1`.
- O HUD de depuração (`#hud`) continua igual. A `RaceBar` só aparece na Corrida (já é assim).

- [ ] **Step 1: Testes que falham** — `formatClock`, `hearts`, `cardLine` e `endText` em cada `reason`, incluindo o empate e a vitória de uma IA. Também `survivalIntense(timeLeft, humanLives)` (exportada de `music.ts`): `(31, 3) → false`, `(30, 3) → true`, `(100, 1) → true`.
- [ ] **Step 2: Rode e veja falhar.**
- [ ] **Step 3: Implemente.**
- [ ] **Step 4: Rode** `npm run check && npm test`. No navegador, jogue uma Sobrevivência pelo console e confira:
  - o relógio e os cartões;
  - o `-1 ♥`, o pisca da invulnerabilidade e o 3-2-1;
  - a tela de fim com o motivo;
  - nenhum erro no console.
- [ ] **Step 5: Commit** — `feat: interface, sons e música da Sobrevivência`

---

### Task 7: Lobby e menu

**Files:**
- Create: `src/lobby.ts`
- Modify: `index.html`, `src/style.css`, `src/main.ts`, `src/config.ts` (tira `raceMode`, `aiCount` e `aiDifficulty` de `DEFAULTS`/`SLIDERS`; nenhum outro arquivo os usa)
- Test: `tests/lobby.test.ts`

**Interfaces:**
- Consumes: `MatchConfig` com `mode: GameMode` (Tarefa 1).
- Produces (`src/lobby.ts`):
  - `export const LOBBY_KEY = 'fablestack-lobby'`.
  - `loadChoice(storage: Pick<Storage, 'getItem'>): MatchConfig`:
    - Lê o JSON guardado e valida cada campo.
    - Padrão: `{ mode: 'race', aiCount: 1, difficulty: 'normal' }`.
    - JSON inválido ou campo fora do domínio → usa o padrão daquele campo.
  - `saveChoice(storage: Pick<Storage, 'setItem'>, c: MatchConfig): void`.
  - `class Lobby { constructor(root: HTMLElement, onPlay: (c: MatchConfig) => void); open(): void; close(): void; get isOpen(): boolean }`.
- HTML `#lobby` (por cima de tudo; fundo escuro translúcido e botões roxos, no visual do HUD):
  - Três cartões de modo:
    - Corrida — "Chegue à Gema";
    - Sobrevivência — "Não deixe cair";
    - Treino — "Sozinho, sem pressa".
  - Linha "Você + 1 / 2 / 3 IAs".
  - Linha "Fácil / Normal / Difícil". As duas linhas somem no Treino.
  - Botão grande **Jogar**.
  - Toques grandes, funcionando em retrato e paisagem.
- `main`:
  - Abre com o lobby aberto. A partida inicial é criada com `loadChoice`, mas não roda: `step` não é chamado enquanto `lobby.isOpen`, igual à pausa.
  - "Jogar": `saveChoice` → `restartMatch(choice)` → `lobby.close()` → `sfx.unlock()` e música (o toque já é o gesto que libera o áudio).
  - Tela de fim: botões `#end-again` (mesma configuração) e `#end-menu` (abre o lobby e para os sons).
  - No ⚙: sai `b-mode`, `b-ais` e `b-diff`, e entra o botão `#b-menu` ("Menu").
  - "Valores padrão" não mexe na escolha do lobby.

- [ ] **Step 1: Testes que falham** (`tests/lobby.test.ts`):
  - `loadChoice` sem nada guardado → padrão;
  - salvar e carregar devolve o mesmo valor;
  - `'{"mode":"x","aiCount":9}'` → padrão campo a campo;
  - `'lixo'` → padrão;
  - `{ mode: 'survival', aiCount: 3, difficulty: 'hard' }` é preservado.
- [ ] **Step 2: Rode e veja falhar.**
- [ ] **Step 3: Implemente.**
- [ ] **Step 4: Rode** `npm run check && npm test && npm run build`.
- [ ] **Step 5: Commit** — `feat: lobby para escolher modo, IAs e dificuldade`

---

### Task 8: Verificação no navegador (controlador)

- [ ] Recarregue o jogo e percorra o fluxo:
  1. Abre no lobby, com a última escolha marcada.
  2. Corrida → fim → Menu.
  3. Sobrevivência → perde uma vida → fim → Jogar de novo.
  4. Treino.
- [ ] Teste a pausa e o ⚙ no meio da Sobrevivência: o relógio não anda.
- [ ] Teste no tamanho de celular (`resize_window` com o preset `mobile`, em retrato e em paisagem): o lobby e os cartões cabem na tela.
- [ ] Meça o desempenho como na medição de sempre (1280×720@2, Sobrevivência com 3 IAs). Alvo: p95 ≈ 17 ms.
- [ ] Rode a bancada completa `npm run bench:ai` (perf, strength e survival). Rode `npm test` e `npm run build`.
- [ ] Atualize `docs/backlog.md`: a Sobrevivência e o lobby vão para "Feito recentemente", e entram ajustes de ouvido para os sons novos.
