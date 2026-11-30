# Modo Corrida contra IA — Design

Data: 2026-11-30 · Projeto: Fablestack (jogo web inspirado nas mecânicas de torre + física + magias)

## Intenção

Transformar o protótipo de física (torre única, `spike-fisica/`) no primeiro modo jogável de verdade:
**corrida até a Gema do Poder contra adversários controlados por IA**, jogável localmente, sem
precisar de outra pessoa para testar. Primeiro 1 jogador vs 1 IA; depois 2 e 3 IAs (partida de 4).

O porquê: o jogador quer reviver as mecânicas de torre com física e magias, e precisa testar
sozinho. A IA é também um diferencial em relação ao jogo de referência, que não tem adversário IA.

## Objetivos

- Partida completa: começa, os jogadores constroem, alguém canaliza a Gema e vence, tela de fim, reiniciar.
- Adversário IA que constrói uma torre crível usando a mesma física e os mesmos controles do jogador.
- Maldições do jogador atingem a torre da IA e vice-versa.
- IA usa feitiços com critério e maldições sempre que tem uma.
- Arquitetura que escala de 2 para 4 jogadores sem reescrever.

## Não-objetivos (agora)

- Online/multiplayer em rede (mas cada torre já roda em mundo de física próprio, como será no online).
- Arte final (continua a arte provisória em código; PixelLab depois).
- Outros modos (sobrevivência, puzzle), menus elaborados, áudio.
- Seleção de alvo de maldição pelo jogador.
- IA por aprendizado de máquina.

## Anti-objetivos (seria um fracasso mesmo "funcionando")

- IA que trapaceia de forma visível: teleporta peças, vê peças futuras que o jogador não vê, ignora a física.
- IA que joga mal de um jeito "burro" e repetitivo (empilha sempre no mesmo lugar, derruba a própria torre toda hora).
- Queda de desempenho perceptível: o jogo do humano não pode engasgar enquanto a IA "pensa".
- Perder o que já foi calibrado na física (encaixe, aderência, estabilidade, alinhamento).

## Restrições e estado atual

Base de código: `spike-fisica/` (Vite + TypeScript + Planck.js, canvas 2D). Módulos atuais:
`game.ts` (mundo, peça ativa, física, estados), `spells.ts` (feitiços), `curses.ts` (maldições),
`pieces.ts` (catálogo de 10 construções + saco), `art.ts` (arte), `render.ts`, `effects.ts`,
`knight.ts` (gatinho cavaleiro), `input.ts`, `config.ts` (parâmetros com painel ⚙), `main.ts`.

Hoje `Game` contém um único mundo/torre e é ao mesmo tempo "o jogador". Valores calibrados
(gravidade 10, atrito 1,2, aderência 0,5, subpassos 3, folgas de colisão, força de impacto/empurrão etc.)
devem ser mantidos e compartilhados por todos os jogadores.

Decisão de como construir (escolha minha, ver Abordagens): o modo corrida é construído **evoluindo esse
código**, que deixa de ser protótipo descartável e vira a base do jogo.

## Abordagens consideradas (IA)

1. **Simular antes de jogar** — *escolhida pelo jogador.* A IA monta uma cópia invisível da própria torre,
   testa as jogadas possíveis (posições × rotações) deixando a peça cair na física real, dá nota a cada
   resultado e executa a melhor com os mesmos controles do humano. Entende física real (equilíbrio,
   aderência, sabão, peças novas). Custo de CPU, administrável espalhando o trabalho entre quadros.
2. Heurística de "Tetris" sem física (perfil do topo) — barata, mas cega para equilíbrio; a IA pareceria
   burra. Pode servir apenas de pré-filtro da abordagem 1.
3. Aprendizado de máquina — caro, lento de desenvolver, difícil de controlar e balancear. Descartado.

## Regras do modo corrida

- Cada jogador tem sua ilha (largura igual à atual) e sua torre, num **mundo de física separado**. As torres nunca interagem fisicamente.
- Todos recebem as mesmas peças? **Não:** cada jogador tem seu próprio saco aleatório (escolha minha; evita que a IA "copie" e mantém variedade).
- **Gema do Poder** flutua numa altura fixa `gemHeight` acima da ilha (padrão: 30 blocos, ajustável no painel ⚙).
- **Canalizar:** quando o topo da torre (peças apoiadas e paradas, a medida `towerTop` já existente) está na
  altura da Gema ou acima **e** a torre está estável (critério de estabilidade já existente), um anel de
  canalização enche em **3 s**. Se a torre deixar de estar estável ou o topo cair abaixo da linha, o anel zera.
- **Enquanto o topo estiver na linha da Gema, as peças desse jogador param de nascer** (decisão do jogador).
  Se já havia uma peça na mão, ela continua caindo normalmente e precisa assentar; a peça na mão não conta
  para a estabilidade, só as já colocadas. Se o topo cair abaixo da linha, as peças voltam a nascer.
  O anel reaproveita o contador de estabilidade que já existe (`stableTime`). Maldições inimigas continuam
  podendo atrapalhar durante a canalização.
- Ao completar a canalização: **vitória**. Animação: raio da Gema na torre vencedora e as outras torres
  se desfazem (peças explodem/caem). Tela de fim com "Vitória"/"Derrota" e botão de jogar de novo.
- Não há vidas nem penalidade por peça perdida além do tempo perdido.
- **Magias:** relógio único de 30 s compartilhado por todos (todos recebem ao mesmo tempo), ritmo
  3 feitiços → 1 maldição, magia nova substitui a não usada (como hoje). Cada jogador tem seu próprio sorteio de elemento/arcano.
- **Alvo das maldições:** o adversário com a torre mais alta (excluindo quem lança). Em 1v1 é sempre o outro.
  A bolha d'água do alvo bloqueia, como hoje. "Resetar a peça na mão" vale para o alvo.
- Feitiços continuam afetando a própria torre de quem lança.

## Tela

- **Uma câmera global** (decisão do jogador): todas as ilhas ficam lado a lado no mesmo cenário (humano à
  esquerda). Cada torre continua num mundo de física próprio; na tela, cada mundo é desenhado com um
  deslocamento horizontal fixo (a ilha dele).
- A câmera **acompanha quem estiver mais alto** e **ajusta o zoom** (afasta/aproxima) para enquadrar as
  torres conforme a situação, com zoom mínimo e máximo para não ficar distante demais. Movimento suave,
  como a câmera atual. Enquadramento exato (margens, quanto da torre mais baixa precisa aparecer,
  velocidade do zoom) fica para quem constrói, calibrando jogando.
- **Barra lateral de progresso:** uma faixa vertical na lateral da tela mostra, em tempo real, a altura de
  cada jogador com a **cabeça do personagem** dele, mais a marca da Gema no topo da faixa.
- **Visão solo:** opção em que a câmera foca só na sua torre (como a câmera atual). Ligada automaticamente
  no celular (toque/tela pequena); no desktop, alternável no painel ⚙ (e por uma tecla, a definir).
  A barra lateral continua visível na visão solo, para você saber como estão os outros.
- Cada torre mostra: ilha, torre, cavaleiro do jogador ao lado, ícone de magia, a linha da Gema e a Gema,
  e o anel de canalização.
- Cada jogador tem um cavaleiro animal diferente (provisório em código: gatinho = humano; raposa, coelho, urso
  = IAs, reaproveitando o desenho atual com cores/orelhas diferentes).
- HUD de desenvolvimento e painel ⚙ continuam (aplicam a todos).

## Arquitetura (decidida)

- Separar `Game` em:
  - **`Board`** (um por jogador): mundo Planck, ilha, peças, peça ativa, estados, feitiços/maldições ativos
    nessa torre, eventos. Recebe `Input` a cada passo. Tudo que `Game` faz hoje por torre.
  - **`Match`**: lista de jogadores (Board + controlador + cavaleiro), relógio de magia compartilhado,
    roteamento de maldições para o alvo, regra da Gema/canalização, estado da partida (jogando/fim).
- **Controladores** produzem o `Input` de cada Board: `HumanController` (teclado/toque atuais) e `AIController`.
- Renderização: o `render` atual passa a desenhar todos os Boards numa cena só, cada um com o deslocamento horizontal da sua ilha, sob a câmera global (ou a câmera solo).

## IA

### Ciclo de decisão
- Quando nasce a peça da IA, e depois **a cada 2 s** enquanto ela cai, a IA tira uma **foto** da própria
  torre (posições, ângulos, velocidades, formas, estados como sabão/molhado/queimado/flutuando/pedra)
  e reconstrói um **mundo de simulação separado** com essa foto.
- Também refaz a foto imediatamente quando algo invalida o plano: maldição recebida (peça resetada),
  peça perdida, peça da torre destruída.
- Gera candidatos: todas as posições x alcançáveis (passo de meio bloco dentro do alcance lateral) × 4 rotações.
  Pré-filtro opcional pelo perfil do topo para descartar candidatos absurdos.
- Para cada candidato: coloca a peça acima da torre na posição/rotação, deixa cair com a velocidade normal,
  libera quando tocar (mesmas regras de soltura do jogo), simula ~1,5 s após o pouso.
- Nota (pesos ajustáveis no código): + altura do topo ganho; − forte por peça que caiu da ilha;
  − inclinação/movimento residual; − buracos e irregularidade do topo; + topo plano/largo; + proximidade
  da Gema quando perto dela. Ruído aleatório na nota conforme dificuldade.
- O trabalho é **dividido entre quadros** (orçamento fixo de candidatos/passos por quadro) para não engasgar.
- **Custo (escolha minha):** a queda simulada de cada candidato começa **logo acima do ponto de pouso**
  (topo da coluna + ~1 bloco), não da altura de nascimento — o caminho até ali é livre e não muda o resultado.
  Isso corta a simulação de ~5 s para ~1,5–2 s por candidato. Candidatos fora da ilha (longe de qualquer apoio)
  são descartados antes. Alvo de desempenho: liso no desktop com 3 IAs e no celular com 1 IA. Se não bastar,
  mover a IA para um Web Worker (a lógica de Board/física já não depende do DOM) — decidir só se medido.
- **Fidelidade da foto (escolha minha):** reconstrói formas, posições, velocidades, estados de material
  (sabão/molhado/queimado/erva), peças de pedra (estáticas) e flutuantes (mola), aderência e terremoto ativo,
  porque tudo isso já existe no código e decide se a torre aguenta.

### Execução
- A IA aperta os mesmos controles: gira até a rotação escolhida, move até a coluna, acelera a queda quando
  alinhada (sem acelerar se a jogada for delicada), com tempo de reação.
- Nunca teleporta, nunca vê peças além da "próxima" que o humano também vê.
- Usa o empurrão (U/I)? **Não nesta etapa** (escolha minha; mantém a IA previsível).

### Magias da IA
- **Maldição:** lança assim que recebe.
- **Feitiços (critério, escolha minha a validar jogando):**
  - Terra (endurecer): na peça atual quando a melhor jogada encontrada ainda tem nota de risco alta
    (balanço/inclinação), ou quando a torre está instável.
  - Ar (flutuar): quando a melhor jogada tem a peça pendurada (parte sem apoio).
  - Água (bolha): quando algum adversário está segurando uma maldição (informação visível no ícone dele).
  - Fogo (destruir última peça): quando a última peça colocada piorou a torre (inclinação/buraco) acima de um limiar.
  - Arcanos: Ar/Água arcanos lançados logo; Terra arcana (ilha flutuante) quando a ilha ajudaria a subir;
    Fogo arcano quando o topo está bagunçado.
  - Se faltar pouco para a magia ser substituída (≤ 3 s) e ainda não foi usada, usa se for inofensiva (Água, Terra).
- Opcional depois: avaliar feitiços também pela simulação (simular jogada com e sem o feitiço).

### Dificuldade
- Fácil / Normal / Difícil variam: tempo de reação, chance de escolher a 2ª/3ª melhor jogada,
  quantidade de candidatos avaliados, se acelera a queda. Padrão: Normal. Seleção no painel ⚙.
- **Força alvo (escolha minha):** Normal = dá para vencer com esforço; Difícil = geralmente vence;
  Fácil = perde para quem joga com atenção. Calibrar jogando.

## Modos e configuração (escolha minha)

- O modo atual de torre única continua como **"Treino"** (sem Gema, sem IA, com torre de teste e ajustes),
  útil para calibrar física. `Match` suporta 1 jogador sem Gema para isso.
- No painel ⚙: modo (Treino / Corrida), número de IAs (1–3), dificuldade, altura da Gema. Mudar reinicia a partida.
  Sem menus por enquanto.

## Etapas

1. Refatorar `Game` → `Board` + `Match` mantendo o modo atual funcionando (1 jogador). Sem mudança visível.
2. Duas ilhas lado a lado: humano + segundo Board controlado por uma IA trivial (só deixa cair) para validar câmera global com zoom, barra lateral, visão solo e roteamento de maldições.
3. Gema, canalização, vitória/derrota, fim de partida.
4. IA de simulação (posicionamento).
5. IA de magias.
6. Dificuldades.
7. Depois de jogado e aprovado: 3 jogadores, depois 4 (ajustar limites de zoom).

## Deixado para quem constrói

- Pesos exatos da nota, orçamento de CPU por quadro, número de candidatos por dificuldade.
- Formato da animação de vitória/destruição e da tela de fim (simples).
- Cores/detalhes dos cavaleiros provisórios das IAs.
- Espaçamento entre as ilhas e limites de zoom da câmera global.
