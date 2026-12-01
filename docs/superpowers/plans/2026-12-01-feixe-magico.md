# Feixe mágico — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lançar magia vira "erguer a arma e disparar um feixe de luz em pixel até o alvo", e a magia só faz efeito quando o feixe chega.

**Architecture:** A regra ganha um lançamento agendado no `Board` (evento `castStart`, aplicação depois de `CAST_WINDUP`). Um módulo novo `src/beam.ts` guarda e desenha os feixes em "pixels de sprite". Os cavaleiros em sprite ganham folhas de lançar (PixelLab) e a montaria reage por código em `src/sprites.ts`; `main.ts` liga os eventos aos feixes e às animações.

**Tech Stack:** TypeScript, Vite, Planck.js, Canvas 2D, Vitest; sprites do PixelLab tratados com `sharp` (scripts de imagem fora do repositório).

**Spec:** `docs/superpowers/specs/2026-12-01-feixe-magico-design.md`

## Global Constraints

- O efeito acontece quando o feixe chega: `CAST_WINDUP = 5 / 9` s (quadro 5 da animação a 9 fps).
- Animação de lançar: 12 quadros a 9 fps (`CAST_ANIM = 12 / 9` s), sela e pernas travadas.
- Pixel art a 32 px por bloco: o feixe é desenhado em quadrados de lado `ppu / 32`, sem gradiente nem linha antialiased.
- Física, valores calibrados e IA não mudam, a não ser pelo atraso.
- `npm run bench:ai` antes e depois: a IA não pode perder mais peças nem construir menos.
- Cada geração no PixelLab só com o ok do jogador, informando o custo (orçamento do jogador: 200; usados 86).

## Review Focus

- Lançar de novo durante o atraso (apertar J duas vezes, ou a IA pedir de novo): o segundo pedido não faz nada, o espaço já está vazio. Teste na Task 1.
- Partida termina (alguém canaliza a Gema) com uma maldição pendente: a maldição não cai na torre de ninguém depois do fim. Teste na Task 2.
- Feitiço de encantar com a peça ativa assentando durante o atraso: o encantamento vai para a próxima peça, não se perde. Teste na Task 1.
- Feitiço sem alvo (Vida; Água arcana sem peça ativa): o feixe ainda tem para onde ir (topo da própria torre). Teste na Task 3.
- Quatro jogadores lançando no mesmo quadro: feixes não se acumulam para sempre (todos expiram). Teste na Task 3.

---

### Task 1: Lançamento agendado no Board

**Files:**
- Modify: `spike-fisica/src/board.ts` (tipo `GameEvent`, `castMagic`, `step`, `reset`, `receiveCurse`)
- Test: `spike-fisica/tests/board.test.ts`, `spike-fisica/tests/match.test.ts` (testes que chamam `castMagic()` e esperam efeito na hora)

**Interfaces:**
- Produces:
  - `export const CAST_WINDUP = 5 / 9;` em `board.ts`
  - evento novo `{ type: 'castStart'; kind: 'spell' | 'curse'; element: SpellElement; arcane: boolean }`
  - `Board.pendingCast: { kind: 'spell' | 'curse'; t: number } | null` (t = segundos até aplicar)
  - `Board.resolvePendingCast(): void` — aplica agora o pendente (usado pelo `step` e pelos testes)
  - `Board.cancelPendingCast(): void`
  - `Board.receiveCurse(c: Curse, from?: number): boolean` e o evento `curseCast` com `from?: number`

- [ ] **Step 1: Testes que falham** (em `tests/board.test.ts`, `describe('Board: lançamento agendado')`)

```ts
it('castMagic agenda: emite castStart e só aplica depois de CAST_WINDUP', () => {
  const b = new Board({ ...DEFAULTS });
  b.spells.grant({ element: 'water', arcane: false });
  b.castMagic();
  expect(b.spells.slot).toBeNull();
  expect(b.events.some((e) => e.type === 'castStart')).toBe(true);
  expect(b.spells.bubbleTime).toBe(0);
  run(b, Math.ceil(CAST_WINDUP / DT) + 1);
  expect(b.spells.bubbleTime).toBeGreaterThan(0);
  expect(b.events.some((e) => e.type === 'cast')).toBe(true);
});

it('pedir de novo durante o atraso não lança duas vezes', () => {
  const b = new Board({ ...DEFAULTS });
  b.curses.grant({ element: 'earth', arcane: false });
  const spy = vi.fn();
  b.onCurseCast = spy;
  b.castMagic();
  b.castMagic();
  run(b, Math.ceil(CAST_WINDUP / DT) + 1);
  expect(spy).toHaveBeenCalledTimes(1);
});

it('encantamento com a peça assentada no atraso vai para a próxima peça', () => {
  const b = new Board({ ...DEFAULTS });
  untilActive(b);
  b.spells.grant({ element: 'earth', arcane: false });
  b.castMagic();
  b.active = null; // a peça "assentou" durante o atraso
  b.resolvePendingCast();
  expect(b.spells.takeQueuedEnchant()).toBe('earth');
});

it('reset e cancelPendingCast descartam o pendente', () => {
  const b = new Board({ ...DEFAULTS });
  b.spells.grant({ element: 'water', arcane: false });
  b.castMagic();
  b.cancelPendingCast();
  run(b, Math.ceil(CAST_WINDUP / DT) + 1);
  expect(b.spells.bubbleTime).toBe(0);
});
```

Nos testes existentes que esperam efeito imediato (`board.test.ts` nas linhas com `b.castMagic()`; `match.test.ts` em "curse goes to the opponent", "opponent bubble blocks the curse", "training curse hits own tower"), acrescentar `b.resolvePendingCast()` (ou `pl.board.resolvePendingCast()`) logo depois de cada `castMagic()`. As asserções não mudam.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd spike-fisica && npx vitest run tests/board.test.ts tests/match.test.ts`
Expected: FAIL (`CAST_WINDUP`/`resolvePendingCast` não existem).

- [ ] **Step 3: Implementar em `board.ts`**

`castMagic()`: se já há `pendingCast`, não faz nada. Com feitiço no espaço: guarda o feitiço, esvazia `spells.slot`, cria `pendingCast = { kind: 'spell', t: CAST_WINDUP }`, emite `castStart`. Com maldição: igual, com `kind: 'curse'`. `resolvePendingCast()` aplica exatamente o que `castMagic()` aplicava antes (feitiço: o corpo atual de `spells.cast()` com o feitiço guardado; maldição: evento `curseSent` + `onCurseCast(c)`) e zera o pendente. `step(dt)`: desconta `dt` do pendente e chama `resolvePendingCast()` ao chegar a 0. `reset()` e `cancelPendingCast()` zeram o pendente. `spells.cast()` passa a receber o feitiço como parâmetro (`cast(s: Spell)`) em vez de ler o espaço. `receiveCurse(c, from?)` repassa `from` no evento `curseCast`.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd spike-fisica && npx vitest run`
Expected: todos passam (os 199 de antes + os novos).

- [ ] **Step 5: Commit**

```bash
git add spike-fisica/src/board.ts spike-fisica/src/spells.ts spike-fisica/tests/board.test.ts spike-fisica/tests/match.test.ts
git commit -m "feat: magia agendada (efeito quando o feixe chega)"
```

### Task 2: Origem da maldição e cancelamento no fim da partida

**Files:**
- Modify: `spike-fisica/src/modes/race.ts:16`, `spike-fisica/src/modes/survival.ts:45` e `:54`, `spike-fisica/src/match.ts:181`
- Test: `spike-fisica/tests/match.test.ts`

**Interfaces:**
- Consumes: `Board.receiveCurse(c, from?)`, `Board.cancelPendingCast()`, `Board.resolvePendingCast()` (Task 1)
- Produces: evento `curseCast` na torre atingida com `from` = índice de quem lançou

- [ ] **Step 1: Testes que falham**

```ts
it('curseCast diz de quem veio a maldição', () => {
  const m = mk(race1());
  m.players[0].board.curses.grant({ element: 'earth', arcane: false });
  m.players[0].board.castMagic();
  m.players[0].board.resolvePendingCast();
  const ev = m.players[1].board.events.find((e) => e.type === 'curseCast');
  expect(ev && 'from' in ev ? ev.from : undefined).toBe(0);
});

it('maldição pendente não cai depois do fim da partida', () => {
  const m = mk(race1());
  m.players[0].board.curses.grant({ element: 'earth', arcane: false });
  m.players[0].board.castMagic();
  m.end({ winner: 0, reason: 'gem' }); // Match.end(result: MatchResult); use um EndReason válido de modes/types.ts
  run(m, Math.ceil(CAST_WINDUP / DT) + 2);
  expect(m.players[1].board.curses.quakeTime).toBe(0);
});
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `cd spike-fisica && npx vitest run tests/match.test.ts` · Expected: FAIL nos dois.

- [ ] **Step 3: Implementar**

Em `race.ts` e `survival.ts`, `onCurseCast` passa `pl.index` como `from`. Em `Match.end(result)` (`match.ts`), chamar `cancelPendingCast()` em todos os tabuleiros; ao eliminar alguém na Sobrevivência (`survival.ts:54`), no tabuleiro dele. Os testes importam `CAST_WINDUP` de `../src/board`.

- [ ] **Step 4: Rodar e ver passar** — Run: `cd spike-fisica && npx vitest run` · Expected: tudo passa.

- [ ] **Step 5: Commit** — `git commit -m "feat: maldição sabe a origem; pendentes cancelados no fim"`

### Task 3: Módulo do feixe (`src/beam.ts`)

**Files:**
- Create: `spike-fisica/src/beam.ts`
- Test: `spike-fisica/tests/beam.test.ts`

**Interfaces:**
- Produces:
  - `export type BeamKind = 'fire' | 'water' | 'air' | 'earth' | 'life' | 'arcane' | 'curse';`
  - `export function beamKind(element: SpellElement, arcane: boolean, curse: boolean): BeamKind` (arcano ganha de elemento; maldição ganha de tudo)
  - `export function beamCells(x0: number, y0: number, x1: number, y1: number, cell: number): { x: number; y: number }[]` — centros dos quadrados (lado `cell`, em blocos) ao longo do segmento, sem repetidos, primeiro na origem e último no alvo
  - `export const BEAM_FIRE = 0.15; export const BEAM_FADE = 0.2;`
  - `export class Beams { add(b: { x0: number; y0: number; x1: number; y1: number; kind: BeamKind }): void; charge(x: number, y: number, kind: BeamKind, dt: number): void; update(dt: number): void; draw(ctx: CanvasRenderingContext2D, toX: (x: number) => number, toY: (y: number) => number, ppu: number, time: number): void; get count(): number; clear(): void }`

- [ ] **Step 1: Testes que falham**

```ts
it('beamKind: maldição > arcano > elemento', () => {
  expect(beamKind('fire', false, false)).toBe('fire');
  expect(beamKind('fire', true, false)).toBe('arcane');
  expect(beamKind('fire', true, true)).toBe('curse');
  expect(beamKind('life', false, false)).toBe('life');
});
it('beamCells cobre o segmento em passos de um pixel de sprite', () => {
  const c = beamCells(0, 0, 1, 0, 1 / 32);
  expect(c[0]).toEqual({ x: 0, y: 0 });
  expect(c[c.length - 1].x).toBeCloseTo(1, 5);
  expect(c.length).toBe(33);
});
it('feixes expiram depois de BEAM_FIRE + BEAM_FADE', () => {
  const b = new Beams();
  for (let i = 0; i < 4; i++) b.add({ x0: 0, y0: 0, x1: 5, y1: 5, kind: 'fire' });
  expect(b.count).toBe(4);
  b.update(BEAM_FIRE + BEAM_FADE + 0.01);
  expect(b.count).toBe(0);
});
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `cd spike-fisica && npx vitest run tests/beam.test.ts` · Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar `src/beam.ts`**

`draw` pinta, para cada feixe, quadrados de lado `ppu / 32` (mínimo 1 px) nas células de `beamCells`, em três camadas (borda escura do elemento, corpo colorido, miolo branco) com espessura que cai linearmente na dissipação; clarão no alvo (quadrado grande branco que encolhe) durante `BEAM_FIRE`; e o enfeite do elemento conforme o spec (fogo: brasas laranja subindo; água: deslocamento em senoide de ±2 px de sprite ao longo do feixe + gotas; ar: duas linhas finas em espiral em volta do corpo + tufos; terra: quadrados marrons maiores espalhados ao longo; vida: cruzinhas verdes; arcano: espessura +50% e estrelinhas; maldição: zigue-zague de ±3 px de sprite trocando a cada 0,05 s, vermelho com miolo preto). `charge` solta quadradinhos que convergem para (x, y) (para a carga durante o atraso). Sem `createLinearGradient`/`createRadialGradient` e sem `save/restore` por célula.

- [ ] **Step 4: Rodar e ver passar** — Run: `cd spike-fisica && npx vitest run tests/beam.test.ts` · Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: feixe mágico em pixel por elemento"`

### Task 4: Ligar eventos ao feixe (main + render)

**Files:**
- Modify: `spike-fisica/src/main.ts` (laço de eventos ~linhas 470–520), `spike-fisica/src/render.ts` (desenhar `beams` depois dos cavaleiros), `spike-fisica/src/knight.ts` (`CAST_TIME` → duração da animação nova)

**Interfaces:**
- Consumes: eventos `castStart`, `cast` (com `target`), `curseCast` (com `from`, `target`, `blocked`) — Tasks 1–2; `Beams` — Task 3; `swordTip(kn)`
- Produces: `KnightState.castT` contado a partir de `castStart`, com `CAST_ANIM = 12 / 9` exportado de `knight.ts`

- [ ] **Step 1: Implementar**

`castStart` → `kn.castT = CAST_ANIM`, `kn.castColor` pela cor do tipo (curse → `CURSE_COLOR`). Enquanto `CAST_ANIM - kn.castT < CAST_WINDUP`, `beams.charge(tip.x, tip.y, kind, dt)`. `cast` → `beams.add` da ponta da arma até `ev.target + ox`; sem `target`, até `(ox, board.towerTop + 1)`. `curseCast` na torre atingida → `beams.add` da ponta da arma do cavaleiro `ev.from` até `target` (bloqueada: até o centro da bolha, `(0, towerTop / 2)`) com `kind: 'curse'`. `beams.update(dtv)` por quadro; `beams.clear()` ao reiniciar a partida. O efeito antigo `fx.trail` na ponta da arma sai.

- [ ] **Step 2: Verificar no navegador**

Run: `preview_start` do `spike-fisica`, Corrida com 1 IA, lançar (J) cada tipo usando o painel/depuração para dar o feitiço.
Expected: carga na ponta por ~0,55 s, feixe da arma até o alvo no instante do efeito, maldição saindo do cavaleiro da IA até a torre do jogador; sem erros no console.

- [ ] **Step 3: Rodar os testes** — Run: `cd spike-fisica && npx vitest run` · Expected: tudo passa.

- [ ] **Step 4: Commit** — `git commit -m "feat: feixe liga a ponta da arma ao alvo da magia"`

### Task 5: Animações de lançar dos cavaleiros (PixelLab)

**Files:**
- Create: `art/personagens/dom-bento/montado/lancar/`, `art/personagens/bordo/montado/lancar/` (originais e quadros), `spike-fisica/public/sprites/dom-bento-lancar.png`, `spike-fisica/public/sprites/bordo-lancar.png`
- Modify: nenhum código

**Interfaces:**
- Produces: folha de 12 quadros por cavaleiro, com o mesmo tamanho de quadro do Idle montado (Dom Bento 86×98; Bordô 98×102), mesmo ponto da sela, e a ponta da arma por quadro (`[x, y][]`, 12 itens) anotada no `README` da pasta `lancar/`.

- [ ] **Step 1: Pose-chave** (1 geração por cavaleiro, com ok do jogador): `edit_image_pixen` no quadro 0 do Idle montado — Dom Bento com a espada apontada para a frente na altura do ombro; Bordô com a corda solta logo após o disparo. Sela, pernas, cabeça e cores iguais.
- [ ] **Step 2: Duas metades** (~2 gerações por cavaleiro): `animate_image` Idle → pose-chave (6 quadros) e pose-chave → Idle (6 quadros), como na batida do Fátuo; montar a sequência 12 = descida[0..5] + volta[0..5], com o quadro 5 na pose-chave.
- [ ] **Step 3: Travar sela e pernas**: medir a sela por quadro (busca de deslocamento na região da sela, como em `montar-idle.js`) e reposicionar cada quadro para a sela ficar parada; travar boca e olhos se mudarem (`travar.js`).
- [ ] **Step 4: Ponta da arma por quadro**: pixel claro mais à frente da lâmina/flecha em cada quadro; conferir ampliado.
- [ ] **Step 5: Prévia GIF sobre a montaria e aprovação do jogador; commit dos arquivos de arte.**

### Task 6: Lançar no sprite + reação da montaria

**Files:**
- Modify: `spike-fisica/src/sprites.ts`, `spike-fisica/src/knight.ts`

**Interfaces:**
- Consumes: folhas e pontas da Task 5; `CAST_ANIM`, `KnightState.castT` (Task 4)
- Produces:
  - `RiderDef` ganha `castFile: string` e `castTips: [number, number][]` (12 itens)
  - `drawMounted(ctx, id, t, u, grey, cast?: { frame: number; color: string })` — com `cast`, usa o quadro de lançar e aplica a reação
  - `riderTipLocal(id, t, castFrame?: number)` — com `castFrame`, usa `castTips`

- [ ] **Step 1: Implementar**: cache por (cavaleiro, animação). Reação da montaria no disparo (quadros 5–8 do lançar): recuo de 3 px de sprite para trás e 2 px para cima no quadro 5, voltando a 0 no quadro 8; brilho de flutuação com a cor da magia por cima do da montaria (alpha 0,5 caindo a 0 no quadro 8); no Fátuo, halo extra ciano em volta do crânio no mesmo intervalo. `knight.ts`: com `castT > 0`, passa `cast.frame = floor((CAST_ANIM - castT) * 9)` e usa `riderTipLocal(..., castFrame)` em `swordTip`.
- [ ] **Step 2: Verificar no navegador**: Dom Bento e Bordô lançando; o feixe sai da ponta da arma do quadro 5; montaria recua e volta; sem tremer a sela.
- [ ] **Step 3: Rodar os testes** — Run: `cd spike-fisica && npx vitest run` · Expected: tudo passa.
- [ ] **Step 4: Commit** — `git commit -m "feat: cavaleiros erguem a arma e a montaria reage ao lançar"`

### Task 7: IA com o atraso

**Files:**
- Modify (só se o bench piorar): `spike-fisica/src/ai/spellBrain.ts`

- [ ] **Step 1: Bench antes** (na branch, num commit anterior à Task 1): `cd spike-fisica && npm run bench:ai` e `npm run bench:ai -- survival`; anotar peças perdidas, altura e vitórias.
- [ ] **Step 2: Bench depois**: os mesmos comandos.
Expected: alvos do bench atingidos e nenhuma piora em peças perdidas, altura média e vitórias do hard.
- [ ] **Step 3: Só se piorar**: em `shouldCast`, para Terra/Ar (encantar a peça ativa), exigir que a peça ativa esteja a mais de `CAST_WINDUP * velocidade de queda + 1` bloco acima do topo da torre; repetir o bench.
- [ ] **Step 4: Commit** — `git commit -m "fix: IA considera o atraso do feixe"` (se houve mudança)
