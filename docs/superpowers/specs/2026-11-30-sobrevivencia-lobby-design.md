# Modo Sobrevivência, regras por modo e lobby — Design

Data: 2026-11-30 · Projeto: Fablestack (`spike-fisica/`)

## Intenção

O jogador gostou do "fator gameplay" da Corrida e quer um segundo jeito de jogar, simples e tenso: **Sobrevivência**.
Em vez de subir até a Gema, o objetivo é **não derrubar peças**: cada peça que cai custa uma vida, e quem tiver mais
peças de pé quando o tempo ou a pilha acabar vence. Junto com isso, o jogo ganha um **lobby** (menu antes da partida)
para escolher o modo e a quantidade de jogadores, e o código passa a ter **as regras de cada modo separadas**, para que
modos novos (e o multiplayer online, no futuro) entrem sem bagunçar os que já existem.

## Objetivos
- Modo Sobrevivência jogável contra 1–3 IAs, com as regras abaixo.
- Cenário de caverna assustadora no lugar do céu e do mar: um buraco com espinhos de pedra em vez de água.
- Magia extra "Vida" (só neste modo).
- IA que joga a Sobrevivência de forma segura (não constrói alto à toa, evita derrubar peças).
- Regras de Corrida, Treino e Sobrevivência em módulos separados; a partida (`Match`) fica só com o que é comum.
- Lobby simples: escolher modo, número de IAs, dificuldade e começar; voltar ao lobby no fim da partida.

## Não-objetivos
- Multiplayer online, várias pessoas no mesmo aparelho, escolha de personagem no lobby.
- Arte nova do PixelLab, músicas novas (reusa as trilhas existentes).
- Mudar a física ou as regras da Corrida.

## Anti-objetivos (fracasso mesmo "funcionando")
- Caverna tão escura que fica difícil ver as peças e onde encaixar.
- IA da Sobrevivência que sobe alto e perde as vidas em segundos (partida sem graça).
- Lobby que atrasa começar a jogar: do lobby à partida tem que ser no máximo 2 cliques/toques ("Jogar" com a última escolha lembrada).
- Refatoração das regras que mude o comportamento da Corrida (os testes atuais da Corrida e o `bench:ai` têm de continuar passando).

## Regras da Sobrevivência (decididas com o jogador)
1. **Relógio de 2:30** e **pilha de 66 peças** para cada jogador.
2. **3 vidas.** Cada peça que **cai no buraco** custa 1 vida. Depois de perder uma vida o jogador fica **1,5 s invulnerável**
   (peças que caem nesse intervalo somem sem custar vida). **A peça que cai continua gasta da pilha** — não volta para as 66
   (com ou sem invulnerabilidade); por isso quem derruba muito termina com menos peças de pé.
3. **Perdeu as 3 vidas → está fora** (para de nascer peça para ele). Se for o humano, é derrota.
4. **Último de pé:** se todos os outros foram eliminados, a partida acaba na hora e o sobrevivente vence.
5. **Pilha acabou:** quando um jogador coloca a 66ª peça, começa uma **contagem de 3 s**; se ele ainda estiver vivo no fim,
   **vence na hora**. (Peça que cair durante a contagem custa vida normalmente.) Se dois terminarem, o primeiro a fechar a
   contagem vence.
6. **Tempo acabou:** vence quem tem **mais peças de pé** na torre; empate → mais vidas; empate de novo → empate (tela "Empate!").
7. **Magias:** as mesmas de hoje (um feitiço a cada 30 s, 3 feitiços e depois 1 maldição), **mais a magia de Vida**.

## Decisões minhas (a conferir)
- **"Peças de pé"** = peças que o jogador soltou e que ainda estão no jogo (não caíram nem foram destruídas). Uma peça
  que a Água arcana transformou em blocos de água conta como 1.
- **Peça destruída na própria torre** (queimada pelo raio, explodida pela bola de fogo, carvão que vira cinza) **não tira vida**,
  porque não caiu. Só tira vida o que cai no buraco (inclusive o que terremoto/meteoro derrubarem). A peça controlada que
  cai no buraco antes de assentar também tira vida.
- **Magia de Vida:** entra no sorteio dos feitiços **só para quem já perdeu ao menos 1 vida** (com 3 vidas ela não vem).
  Normal: +1 vida (máximo 3). Arcana: +1 vida e 3 s de invulnerabilidade. Cor/ícone: verde-coração.
- **Maldições miram** o jogador vivo com **mais peças de pé** (na Corrida continuam mirando a torre mais alta).
- **Eliminado:** o cavaleiro fica acinzentado, a peça que ele controlava some, a torre fica parada no lugar (não desaba);
  ele não recebe mais magias nem é alvo de maldições.
- **Humano eliminado:** a partida acaba na hora com "Derrota" (mesmo que restem várias IAs) — sem modo espectador.
- **Vida perdida:** usa o evento `lost` que o tabuleiro já emite (peça assentada ou peça controlada abaixo de `LOST_Y`);
  não há outro caminho de saída do mundo hoje.
- **Relógio de magias** continua global (3 feitiços + 1 maldição para todos ao mesmo tempo); eliminados são pulados.
  A magia de Vida é sorteada (ou não) no momento da entrega, conforme as vidas daquele jogador.
- **Desempates raros:** se todos os que restavam forem eliminados no mesmo instante, vence quem tem mais peças de pé
  (empate → "Empate!"). Se o relógio zerar durante uma contagem de 3 s, vale o relógio (fim por tempo).
- **Sem Gema** neste modo: as peças nunca param de nascer por altura.
- **Música:** a calma durante a partida; troca para a frenética nos últimos 30 s, ou quando o humano fica com 1 vida.
- **Sons novos** (receitas sintetizadas, como as atuais): perder vida, ganhar vida, "tique" da contagem de 3 s.
- **IA da Sobrevivência:** usa o mesmo planejador, com outro conjunto de pesos (altura quase sem valor; muito peso em apoio,
  inclinação, risco de queda e distância da borda). Usa Vida assim que tiver. Mantém fácil/normal/difícil.

## Interface da Sobrevivência
- **Topo, centro:** relógio `2:30` (pisca vermelho nos últimos 10 s).
- **Por jogador** (substitui a barra lateral da Corrida neste modo): cartão com a cabeça do animal, **♥♥♥**, peças de pé e
  peças restantes da pilha (ex.: `23 de pé · 41 na pilha`). O do humano maior/destacado.
- **Perdeu vida:** coração some com um "estalo", texto flutuante `-1 ♥` sobre a ilha, a ilha e o cavaleiro piscam durante
  os 1,5 s de invulnerabilidade.
- **Contagem de 3 s:** números grandes `3 · 2 · 1` sobre a ilha de quem terminou a pilha.
- **Fim:** a tela de fim atual ("Vitória!/Derrota/Empate!") com o motivo (ex.: "Você terminou a pilha", "Último de pé",
  "Mais peças de pé: 31 × 27") e os botões **Jogar de novo** e **Menu**.

## Cenário da caverna
- Fundo escuro de rocha (gradiente marrom-arroxeado escuro, desenhado uma vez e guardado em cache, como o céu atual),
  estalactites no alto em camadas, algumas tochas/cristais com brilho suave para dar luz.
- No lugar do mar: um **buraco escuro com espinhos de pedra** apontados para cima, logo abaixo das ilhas (as ilhas viram
  plataformas de pedra). Peça que cai: some no escuro com poeira de pedra e um clarão vermelho rápido, no lugar do splash.
- As peças e as ilhas continuam com o mesmo contraste/legibilidade de hoje (a caverna escurece o fundo, não as peças).
- Funciona no modo pixel e respeita as otimizações de desempenho (camadas estáticas em cache, sem gradiente por quadro).

## Regras por modo (arquitetura)
- Novo módulo `src/modes/` com uma interface comum de regras (nomes finais ficam para o plano), algo como:
  `ModeRules { id; setup(match); step(match, dt); onPieceLost(player, ev); canSpawn(player); pickCurseTarget(from); hud(match) }`.
- **Corrida:** move para cá o que hoje está em `Match` (Gema, canalização, alvo da maldição = torre mais alta, vitória por
  canalização, desmoronamento das outras).
- **Treino:** 1 jogador, sem fim de partida.
- **Sobrevivência:** relógio, pilha, vidas, invulnerabilidade, eliminação, contagem de 3 s, último de pé, desempate.
- `Match` mantém: jogadores, IAs e rodízio de quem pensa, relógio de magias (3 feitiços + 1 maldição), eventos da partida,
  posição das ilhas. A configuração `MatchConfig.mode` passa a ser `'race' | 'training' | 'survival'`.
- O cenário (céu+mar ou caverna+espinhos) vem de um "tema" escolhido pelo modo.
- **A Corrida não pode mudar de comportamento:** com as mesmas sementes, a bancada `bench:ai` tem de dar os mesmos
  vencedores e as mesmas alturas de antes da separação, e todos os testes atuais passam sem ajuste de valores.

## Lobby
- Tela em HTML (não desenhada no canvas) que abre ao carregar o jogo, antes de qualquer partida, por cima do canvas,
  com o visual do HUD atual (fundo escuro translúcido, botões roxos). Enquanto o lobby está aberto nenhuma partida roda.
  - **Modo:** três cartões — Corrida ("Chegue à Gema"), Sobrevivência ("Não deixe cair"), Treino ("Sozinho, sem pressa").
  - **Jogadores:** "Você + 1 / 2 / 3 IAs" (escondido no Treino).
  - **Dificuldade:** Fácil / Normal / Difícil (escondido no Treino).
  - Botão grande **Jogar**.
- Lembra a última escolha (`localStorage`), então para jogar de novo basta abrir e tocar em Jogar.
- Na tela de fim: **Jogar de novo** (mesma configuração) e **Menu** (volta ao lobby). No ⚙, botão "Menu" também.
- Os botões de modo / IAs / dificuldade saem do ⚙ (agora ficam no lobby); o ⚙ continua com os ajustes de física e depuração.
- Funciona no celular (toques grandes, retrato e paisagem). A música e os sons são liberados no toque em "Jogar".

## Testes
- Regras puras testáveis sem tela: perda de vida e invulnerabilidade (com tempo simulado), eliminação, último de pé,
  pilha + contagem de 3 s, fim por tempo com desempate, magia de Vida (só aparece com vida faltando; arcana dá invulnerabilidade),
  alvo das maldições na Sobrevivência.
- Corrida sem mudança de comportamento: todos os testes atuais passam e o `bench:ai` continua com a difícil vencendo a fácil.
- IA da Sobrevivência: na bancada, uma partida de 2:30 contra si mesma perde poucas vidas (alvo a definir no plano) e a
  difícil sobrevive mais que a fácil.
- Navegador: lobby → cada modo → fim → Menu; prints da caverna (normal e modo pixel); sem erros no console; desempenho
  igual ao atual (p95 ≈ 17 ms na medição de sempre).

## Deixado para quem constrói
- Nomes exatos da interface de regras e onde cada coisa mora.
- Pesos exatos da IA segura (calibrar na bancada).
- Cores, formas dos espinhos e estalactites, tamanhos dos cartões do lobby.
- Receitas dos sons novos (ajuste fino de ouvido pelo jogador depois).
