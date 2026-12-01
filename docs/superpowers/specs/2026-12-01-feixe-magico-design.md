# Feixe mágico — Design

Data: 2026-12-01 · Projeto: Fablestack (`spike-fisica/`)

## Intenção

Lançar magia vira um momento visível e legível: o cavaleiro **ergue a arma e dispara um grande feixe de
luz mágica** na cor do elemento, que **atravessa a tela até o alvo real**, e **só então** a magia faz efeito.
Hoje a magia age no instante em que é lançada e o único sinal é um brilho na ponta da arma.

## Objetivos

- Animação de lançar para cada cavaleiro em sprite (Dom Bento, Bordô), gerada no PixelLab.
- Reação da montaria ao disparo, por código (Pirulito, Fátuo).
- Feixe por código, em pixel (grade de 32 px por bloco), com aparência própria por elemento.
- O efeito da magia acontece quando o feixe chega (atraso de regra, combinado com o jogador).
- A IA continua jogando tão bem quanto hoje com o atraso.

## Não-objetivos

- Animação de lançar para o coelho e o urso (ainda na arte antiga): eles usam o feixe, mas sem animação nova.
- Reação gerada por IA para as montarias (empinar, rugir): fica para depois, se o recuo por código não bastar.
- Som novo para o feixe: usa os sons de magia que já existem.

## Anti-objetivos

- Feixe com cara de vetor liso (gradiente suave, linha fina antialiased): quebra o estilo pixel.
- Atraso que deixa o jogo "mole" ou que faz a IA perder peças que hoje não perde.
- Queda de desempenho perceptível com 4 jogadores lançando ao mesmo tempo.

## Decisões do jogador

- O feixe vai **até o alvo real** da magia (peça encantada, bolha na torre, torre do adversário na maldição).
- O efeito acontece **quando o feixe chega** (opção escolhida em vez de feixe só visual).
- Animações de 9 a 12 quadros, pixel art a 32 px por bloco, estilo retrô.

## Abordagens consideradas

1. **Animação gerada + feixe por código + atraso de regra** — *escolhida.* Cavaleiros ganham uma animação de
   lançar (PixelLab, pose-chave + interpolação, como a batida do Fátuo); montaria e feixe são código;
   a regra ganha um atraso entre "começar a lançar" e "aplicar".
2. Feixe só visual, efeito instantâneo — mais simples, mas o raio chega numa peça que já mudou (recusada).
3. Feixe gerado como sprite animado — custaria uma animação por elemento e não alcança alvos a distâncias
   variadas; código desenha qualquer comprimento e direção.

## Como funciona

### Linha do tempo de um lançamento (a 9 fps)

| t (s) | Cavaleiro | Feixe | Regra |
|---|---|---|---|
| 0 | começa a animação de lançar (quadro 0) | partículas da cor sendo sugadas para a ponta da arma | magia sai do espaço (não dá para lançar de novo) |
| ~0,55 | quadro 5: aponta / solta | **feixe dispara da ponta até o alvo**, clarão no impacto | **efeito aplicado** (o mesmo código de hoje) |
| 0,55–0,9 | quadros 6–8 | feixe afina e solta faíscas | — |
| até ~1,3 | quadros 9–11, volta ao Idle | — | — |

O feixe é luz: aparece inteiro do instante do disparo até o alvo (sem viajar), então "quando o feixe chega"
é o quadro do disparo. O tempo até o disparo é uma constante (`CAST_WINDUP`, ~0,55 s) compartilhada pela
regra e pela animação.

### Regra (board / spells / curses)

- `Board.castMagic()` passa a **agendar**: guarda o lançamento pendente (feitiço ou maldição), esvazia o
  espaço e emite um evento novo `castStart` (com o tipo, o elemento e se é arcano). Depois de `CAST_WINDUP`,
  aplica exatamente o que é aplicado hoje (`spells.cast()` ou `onCurseCast`), que emite os eventos de hoje
  (`cast`, `curseSent`, `curseCast`).
- O alvo é decidido **na hora de aplicar**, pela lógica atual: se a peça que ia ser encantada já assentou,
  o encantamento vai para a próxima, como já acontece com o arcano.
- Fim de partida, eliminação na Sobrevivência e reinício cancelam o pendente.
- O evento `curseCast` (na torre que recebe) ganha o índice de quem lançou, para o feixe saber de onde sair.

### Cavaleiros (PixelLab)

- Por cavaleiro: 1 pose-chave (arma erguida/apontada) + 2 metades interpoladas (Idle → disparo, disparo →
  Idle), 12 quadros no total, com a **sela e as pernas travadas** (o encaixe na montaria não muda).
- Dom Bento: ergue a espada acima da cabeça e aponta para a frente no disparo.
  Bordô: puxa a corda até o rosto e solta no disparo.
- Cada quadro tem a ponta da arma marcada (o feixe sai dela).
- Custo previsto: ~3–4 gerações por cavaleiro (~8 no total).

### Montarias (código)

- No disparo: recuo de 2–3 px para trás e impulso para cima, voltando em ~0,3 s.
- O brilho de flutuação acende na cor da magia; no Fátuo, a chama (brilho dos olhos e costelas) cresce
  por um instante.

### Feixe (código, `src/beam.ts`)

- Desenhado em "pixels de sprite" (quadrados de `ppu / 32`), rasterizado ao longo do segmento ponta → alvo.
- Fases: **carga** (até o disparo) → **disparo** (~0,15 s, grosso, miolo branco, clarão no alvo) →
  **dissipação** (~0,2 s, afina, faíscas).
- Por elemento:
  - Fogo: laranja-vermelho grosso, tremulando, brasas.
  - Água: azul em senoide, gotas.
  - Ar: ciano claro em espiral, tufos.
  - Terra: verde e marrom, pedrinhas.
  - Vida: verde com cruzinhas.
  - Arcano: roxo, mais grosso, estrelas.
  - Maldição: vermelho e preto em zigue-zague, como raio.
- Coelho e urso (arte antiga) disparam o feixe da ponta da espada atual, sem animação nova.

## Restrições

- Física, IA e valores calibrados não mudam, a não ser pelo atraso.
- `scripts/bench-ai.ts` antes e depois: a IA não pode perder mais peças nem construir menos.
- Testes de regra que assumem efeito instantâneo são atualizados para avançar o tempo do atraso.
- Desempenho: feixe ≤ algumas centenas de retângulos por lançamento; nada de gradiente novo por quadro.

## Fica a critério de quem implementar

- Valores finos: espessura, número de partículas, duração exata das fases, amplitude do recuo.
- Se a IA precisa antecipar o atraso (ex.: lançar Terra um pouco antes) ou se basta a regra atual com o
  alvo decidido na aplicação — decidir pelo resultado do `bench-ai`.
