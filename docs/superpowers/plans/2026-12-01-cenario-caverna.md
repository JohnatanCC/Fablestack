# Cenário da caverna (abismo do Fátuo) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o cenário da caverna (Sobrevivência), hoje desenhado em código, por camadas de sprites em pixel art no visual do conceito aprovado.

**Architecture:** Um módulo novo `caveScenery.ts` espelha `scenery.ts`: carrega as folhas de `public/sprites/caverna/`, monta as camadas pesadas uma vez (tingidas/desfocadas em cache) e, por quadro, só faz `drawImage`. `render.ts` troca `caveBackdrop`/`drawTorches`/`drawPit` por `drawCaveBack`/`drawCaveFront`, com o desenho antigo como reserva enquanto os sprites não carregam. A base de cada torre vira sprite em `renderBoard.ts`.

**Tech Stack:** Vite + TypeScript + Canvas 2D, Vitest; PixelLab Pro Flash (`create_image_pro_flash`) e `animate_image`; `sharp` (scripts no scratchpad) para recortes, emendas e folhas.

**Spec:** `docs/superpowers/specs/2026-12-01-cenario-caverna-design.md` (conceito: `art/cenario/caverna/conceito.webp`)

## Global Constraints

- 32 px de sprite por bloco; estilo pixel cartoon pouco detalhado; sem contorno branco no cenário.
- Animações de 9 a 12 quadros; exceção: chamas do chão com 7.
- Cada geração do PixelLab só com OK do usuário, informando o custo antes. Gasto atual: 97 de 200.
- **Teto da caverna: 60 gerações**, contando retentativas. Se for estourar, corta o 3º fóssil (a garra).
- Pro Flash: lado maior até 96 px = 5 gerações; 100–208 = 6; 212–256 = 9. A imagem de estilo precisa caber no quadro.
- Imagem de estilo: quadro 0 do Fátuo (176×124) para tudo que tem osso; depois do primeiro sprite aprovado, ele vira a âncora dos seguintes.
- Por quadro só `drawImage`/`fillRect`; nada de gradiente novo por quadro; pesado fica em cache.
- `PIT_Y` e as regras da Sobrevivência não mudam. O tema do céu não muda.
- Nunca expor nem commitar `.mcp.json`. Commits só no branch atual; sem push sem o usuário pedir.

## Orçamento de gerações

| Sprite | Tamanho | Custo |
|---|---|---|
| Base da torre (rocha + ossos) | 208×144 | 6 |
| Presas de osso com chama (2–3 na mesma imagem) | 208×144 | 6 |
| Crânio de dragão (fóssil; no jogo ampliado 2×, desbotado e desfocado) | 208×128 | 6 |
| Espinha em arco (fóssil; idem) | 208×112 | 6 |
| Garra (fóssil) — primeiro corte | 208×128 | 6 |
| Estacas de pedra (faixa que repete) | 208×96 | 6 |
| Chamas do chão: 1 quadro + animação de 7 quadros | 96×64 | 5 + 1 |
| Morcego-esqueleto: 1 quadro + bater de asas (9 quadros) | 64×64 | 5 + 1 |
| Estalactites com cristais (faixa do teto) | 208×96 | 6 |
| **Total** | | **54** (48 sem a garra) |

Sem custo: fumaça do lado de fora (nuvens do céu tingidas), lua (pixels por código), camadas de rocha de trás (faixa das estacas tingida), véu azulado.

## Review Focus

- Sprites da caverna ainda carregando (ou falhando): o cenário antigo em código aparece, nada quebra.
- 4 jogadores (câmera afastada): chão e chamas não sobem nem "inundam" a tela; não aparece o fim do cenário nas laterais.
- Câmera no topo da torre mais alta possível: a boca da caverna e o céu aparecem sem buraco nem emenda.
- Peças e cavaleiros legíveis contra todas as camadas (captura com peças empilhadas).
- Largura da ilha diferente de 6 (ajuste do painel): a base em sprite ainda cobre a plataforma.

---

### Task 1: Base da torre (primeira âncora de estilo)

**Files:**
- Create: `art/cenario/caverna/base/` (bruto e final), `spike-fisica/public/sprites/caverna/base.png`

- [ ] **Step 1:** Recortar o quadro 0 do Fátuo (176×124) e enviar como imagem de estilo.
- [ ] **Step 2 (OK do usuário, 6 gerações):** Pro Flash 208×144, fundo transparente: pedaço de rocha roxo-azulada de topo plano com 192 px de largura útil, sustentado por presas de osso curvas e uma coluna de vértebras, como no conceito, pequeno.
- [ ] **Step 3:** Limpar por código: topo reto na linha y do topo da plataforma, pixels soltos, recorte. Mostrar ao usuário ao lado do conceito. Aprovado → vira a âncora de estilo dos próximos.

### Task 2: Camadas do chão (estacas e chamas de 7 quadros)

**Files:**
- Create: `art/cenario/caverna/chao/`, `public/sprites/caverna/estacas.png`, `public/sprites/caverna/chamas.png` (7 quadros de 96×64 lado a lado)

- [ ] **Step 1 (OK, 6):** Estacas de pedra roxas, faixa 208×96 que repete na horizontal. Emenda corrigida por código (fundir bordas).
- [ ] **Step 2 (OK, 5):** Um quadro das chamas ciano largas e onduladas, 96×64, que repete na horizontal.
- [ ] **Step 3 (OK, 1):** `animate_image` com 6 quadros, primeiro e último presos no mesmo quadro → 7 quadros em loop. Corrigir emenda horizontal em todos os quadros.
- [ ] **Step 4:** Prévia GIF (estacas atrás e na frente das chamas) para o usuário.

### Task 3: Presas de osso com fogo e estalactites

**Files:**
- Create: `art/cenario/caverna/fundo/`, `public/sprites/caverna/presas.png`, `public/sprites/caverna/estalactites.png`

- [ ] **Step 1 (OK, 6):** 2–3 presas de osso curvas com chama azul na ponta, 208×144; recortadas em sprites soltos.
- [ ] **Step 2 (OK, 6):** Faixa do teto 208×96: estalactites roxas com cristais ciano, que repete na horizontal.

### Task 4: Fósseis gigantes

**Files:**
- Create: `art/cenario/caverna/fosseis/`, `public/sprites/caverna/fossil-cranio.png`, `fossil-espinha.png`, `fossil-garra.png`

- [ ] **Step 1 (OK, 6):** Crânio de dragão fossilizado, 208×128.
- [ ] **Step 2 (OK, 6):** Espinha dorsal em arco, 208×112.
- [ ] **Step 3 (OK, 6; só se o gasto da caverna estiver ≤ 48 antes dela):** Garra, 208×128.

No jogo eles entram ampliados 2×, tingidos de azul e desfocados (em cache), como a cordilheira do céu.

### Task 5: Morcego-esqueleto

**Files:**
- Create: `art/cenario/caverna/morcego/`, `public/sprites/caverna/morcego.png` (9 quadros de 64×64)

- [ ] **Step 1 (OK, 5):** Morcego-esqueleto de osso creme com chama azul, 64×64, asas abertas.
- [ ] **Step 2 (OK, 1):** `animate_image` 8 quadros de bater de asas, último preso no primeiro → 9 quadros.
- [ ] **Step 3:** Conferir loop e pixels soltos; prévia GIF.

### Task 6: `caveScenery.ts` — camadas no jogo

**Files:**
- Create: `spike-fisica/src/caveScenery.ts`, `spike-fisica/tests/caveScenery.test.ts`
- Modify: `spike-fisica/src/render.ts`, `spike-fisica/src/renderBoard.ts`, `spike-fisica/src/scenery.ts` (exportar `SceneView` e os auxiliares de parallax que forem reaproveitados)

**Interfaces:**
- Consumes: `SceneView` e `pyGround`/`py` de `scenery.ts`; `PIT_Y` de `cave.ts`.
- Produces:
  - `caveReady(): boolean` — todas as folhas carregadas
  - `drawCaveBack(ctx, v: SceneView): boolean` — fundo até antes das torres; `false` se não carregou (o chamador desenha o cenário antigo)
  - `drawCaveFront(ctx, v: SceneView): void` — chamas e estacas da frente, por cima das bases
  - `drawCaveBase(ctx, x: number, y: number, iw: number, ppu: number): boolean` — base de uma torre
  - `caveOpen(camY: number, viewHeight: number): number` — 0..1, quanto do lado de fora aparece
  - `CAVE_TOP: number` — altura (blocos) da boca da caverna

- [ ] **Step 1:** Medir no código a altura máxima que a Sobrevivência alcança (`SURVIVAL_PILE` × altura das peças) e fixar `CAVE_TOP` acima dela.
- [ ] **Step 2: Teste que falha** em `tests/caveScenery.test.ts`:

```ts
it('lado de fora só aparece perto do topo', () => {
  expect(caveOpen(0, 20)).toBe(0);
  expect(caveOpen(CAVE_TOP, 20)).toBe(1);
  const a = caveOpen(CAVE_TOP - 15, 20), b = caveOpen(CAVE_TOP - 5, 20);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(b).toBeGreaterThan(a);
});
```

Run: `npx vitest run tests/caveScenery.test.ts` · Expected: FAIL (módulo não existe)

- [ ] **Step 3:** Implementar `caveScenery.ts`. Ordem das camadas em `drawCaveBack`, de trás para a frente: céu de fora (faixa escura em cache + lua + fumaça = nuvens tingidas, andando) → parede de fundo azul → fósseis (2×, desbotados, desfocados, parallax baixo) → fileira de presas de trás (tingida) → rochas de trás (estacas tingidas) → presas da frente → estalactites do teto presas a `CAVE_TOP` → morcegos (2–3, trajetórias por seno) → faixa escura do abismo abaixo de `PIT_Y` com brilho vermelho em cache. `drawCaveFront`: estacas de trás → chamas (7 quadros a 9 fps, `pyGround`) → estacas da frente. Véu azulado aplicado nas camadas de fundo ao montar o cache.
- [ ] **Step 4:** Run: `npx vitest run tests/caveScenery.test.ts` · Expected: PASS
- [ ] **Step 5:** `render.ts`: no tema `cave`, `drawCaveBack` (reserva: `caveBackdrop` + `drawTorches`); depois das torres, `drawCaveFront` (reserva: `drawPit`). `renderBoard.ts`: `drawCaveBase` no lugar do retângulo cinza (reserva: o retângulo).
- [ ] **Step 6: Verificar no navegador** em Sobrevivência com 2 e com 4 jogadores: capturas no chão, no meio e no topo; peças legíveis; sem inundar; sem fim de cenário nas laterais.
- [ ] **Step 7:** Run: `npx vitest run` · Expected: tudo passa.
- [ ] **Step 8: Commit** — `git commit -m "feat: cenário da caverna em sprites (abismo do Fátuo)"`

### Task 7: Efeitos da peça perdida e limpeza

**Files:**
- Modify: `spike-fisica/src/effects.ts`, `spike-fisica/src/cave.ts`

- [ ] **Step 1:** Peça que cai no abismo: labareda azul subindo (partículas quadradas ciano) no lugar da poeira de pedra; o clarão passa de vermelho para ciano. Sem teste novo se a contagem de partículas não mudar de interface; se mudar, um teste de que elas expiram.
- [ ] **Step 2:** Remover de `cave.ts` o que deixou de ser usado, mantendo a reserva.
- [ ] **Step 3:** Run: `npx vitest run` · Expected: tudo passa. Conferir no navegador.
- [ ] **Step 4: Commit** — `git commit -m "feat: peça perdida vira labareda azul no abismo"`
