# Sons retrô e efeitos visuais aprimorados — Design

Data: 2026-11-30 · Projeto: Fablestack (`spike-fisica/`)

## Intenção

Dar "game feel" ao jogo: cada ação tem um som retrô (estilo 16-bit, combinando com a trilha da corrida)
e os momentos importantes (pouso, batida, magias, maldições, Gema, vitória) ganham efeitos visuais mais fortes.
O jogador quer o jogo mais vivo e mais legível sem mudar as regras.

## Objetivos
- ~30 efeitos sonoros **sintetizados no próprio jogo** (sem arquivos), estilo retrô 16-bit.
- Sons que **variam** com a situação: força do pouso, elemento da magia, versão arcana mais "brilhante".
- Volume de efeitos separado da música, e mudo de efeitos (o da música já existe).
- Efeitos visuais aprimorados para os momentos-chave, funcionando também no modo pixel.

## Não-objetivos
- Arquivos de áudio, mudanças na trilha musical, mudanças de regras/física/IA.
- Contagem regressiva / menus novos.

## Anti-objetivos (fracasso mesmo "funcionando")
- Barulho: dezenas de sons sobrepostos quando várias peças pousam ou 3 IAs jogam ao mesmo tempo.
- Sons ou efeitos que derrubam o desempenho (a IA já usa até ~8 ms por quadro).
- Efeitos que escondem a torre ou atrapalham ver onde encaixar.

## Abordagens consideradas (sons)
1. **Sintetizados no jogo (Web Audio)** — escolhida pelo jogador. Retrô por natureza, zero arquivos, variam por parâmetro.
2. Arquivos gerados fora (ex.: ferramenta de IA/sfxr) — controle total do timbre, mas ~30 arquivos e sem variação.

## Design (decisões minhas, a conferir)

### Motor de som
- Um `AudioContext` único, liberado no primeiro clique/tecla (mesmo momento da música).
- Cada som é uma **receita** em dados (estilo "sfxr"): forma de onda (quadrada, triângulo, dente-de-serra, ruído),
  frequência inicial/final (deslize), duração, envelope (ataque/queda), vibrato, arpejo (sequência de notas) e volume.
  Uma função `play(nome, { intensidade, pan })` monta os osciladores/ruído com `GainNode`s e os descarta ao fim.
- **Anti-barulho:** no máximo 12 vozes ao mesmo tempo; cada som tem um intervalo mínimo entre repetições
  (ex.: pouso 60 ms); sons das IAs tocam mais baixo e com pan (esquerda/direita) conforme a ilha na tela.
- **Visão solo:** só os sons da sua torre + maldições que caem em você + vitória/derrota.
- Volume de efeitos (slider no ⚙) e mudo de efeitos (botão); padrão 0,7.

### Mapa evento → som
| Momento | Som (ideia) |
|---|---|
| Mover / girar (só a sua peça) | "tick" curto / "blip" com deslize |
| Acelerar a queda | sopro de ruído suave enquanto segura |
| Pouso | "tum" grave; mais forte e mais grave com a força do impacto |
| Batida lateral / rebater (U/I) | "clack" metálico curto |
| Peça perdida no mar | queda (deslize descendente) + "splash" de ruído |
| Peça de carvão virando cinzas | ruído "crispy" que some |
| Magia nova recebida | arpejo de 3 notas (maldição: arpejo descendente, menor) |
| Lançar feitiço (ar/terra/água/fogo) | 4 timbres: ar = vento/varredura; terra = "thud" grave; água = bolhas (arpejo rápido); fogo = estalo + ruído |
| Versão arcana | mesmo timbre + oitava acima + brilho (arpejo extra) |
| Bolha estourando | "pop" agudo |
| Maldições | raio = estalo de ruído forte; terremoto = ronco grave longo; sabão = "squeak"; bola de fogo/explosão = boom de ruído; nuvem = sopro; erva = "crunch"; tempestade = chuva (ruído filtrado); meteoros = assobio descendente + boom |
| Perto da Gema / canalizando | tom que sobe com o anel (0→3 s) |
| Vitória / derrota | jingles curtos (maior / menor) |
| Botões da interface | clique |

Novos eventos necessários: `lost` (peça caiu no mar), `move`/`rotate` (só para a peça do jogador humano — vindos do input),
progresso de canalização (já existe `channel` no Match) e vitória (já existe `victory`).

### Efeitos visuais aprimorados (escopo desta rodada)
1. **Vitória:** raio da Gema descendo na torre vencedora + desmoronamento dramático das outras (partículas, tremida).
2. **Ondas de choque** em explosão, meteoro e raio (anel que se expande).
3. **Splash no mar** quando uma peça cai.
4. **Poeira de pouso por material** (madeira = lascas marrons, pedra = pó cinza) e **faíscas** na batida lateral.
5. **Rastro de magia na espada** do cavaleiro ao lançar + faíscas subindo da peça encantada.
6. **Canalização:** partículas subindo da torre para a Gema enquanto o anel enche.
7. **Textos flutuantes:** "Novo recorde!" quando a torre bate a própria altura máxima; "Perfeito!" quando a peça
   assenta reta (inclinação < 2°) e totalmente apoiada.
- Todos os efeitos usam o sistema de partículas atual; limite de partículas (ex.: 400) para proteger o desempenho.

### Decisões complementares (minhas, após revisão)
1. **Pausa, câmera lenta, reinício:** sons curtos são "dispara e esquece"; só os contínuos (acelerar a queda,
   tom de canalização, chuva/ronco de terremoto) têm parada explícita — ao pausar, reiniciar a partida, perder o foco da aba
   ou quando a causa acaba. A câmera lenta (`timeScale`) não muda o tom dos sons.
2. **"Perfeito!"** (só para o jogador humano): 1 s depois de a peça assentar, ela está parada, com inclinação < 2°
   em relação ao quarto de volta mais próximo e com os blocos de baixo todos apoiados (mesmo teste de apoio dos candidatos
   da IA: superfície a ≤ 0,15 bloco sob cada coluna). **"Novo recorde!"** (só humano): quando a altura máxima da própria
   torre sobe pelo menos 1 bloco acima do recorde anterior, a partir de 4 blocos de altura.
3. **O que é "seu" na visão solo:** todo evento emitido no **seu** tabuleiro (inclusive os efeitos das maldições que
   caem em você, que já são emitidos no tabuleiro da vítima) + o envio das suas maldições (`curseSent`) + vitória/derrota.
4. **Mover/girar/acelerar:** vêm do input do jogador humano (fora de `board.events`); o intervalo mínimo por som
   (ex.: 50 ms) evita "metralhadora" com tecla segurada.
5. **Pan das IAs:** pela posição fixa da ilha (índice do jogador), não pela câmera; volume das IAs × 0,35 na visão global.
6. **Limite de 12 vozes:** quando cheio, descarta o som novo de **menor prioridade**; prioridade: vitória/derrota >
   sons do humano e maldições em você > sons das IAs.
7. **Volume e mudo de efeitos:** chaves próprias no `localStorage` (como o mudo da música), fora dos parâmetros de física;
   "Valores padrão" não mexe neles. Slider "Efeitos" + botão "Efeitos: ligados/desligados" no ⚙.
8. **Partículas:** limite global de 400; ao estourar, as mais velhas somem primeiro.
9. **Modo pixel:** os efeitos são desenhados como estão no canvas de baixa resolução (ficam pixelados naturalmente).
10. **Sons sem evento hoje:** cinzas = evento `crumble` existente; erva e demais maldições = `curseCast` (pelo elemento/arcano);
    novo evento só para peça perdida no mar (`lost`).

## Testes
- Funções puras testáveis: mapa evento→som (nome + intensidade + pan), limitador de vozes e intervalo mínimo (com relógio falso),
  critério do "Perfeito!".
- Visual e som conferidos no navegador (prints; som conferido pelo jogador).

## Deixado para quem constrói
- Valores exatos das receitas de som (frequências, durações) — ajustar ouvindo; o jogador dá o retorno final.
- Cores/tamanhos exatos das partículas.
