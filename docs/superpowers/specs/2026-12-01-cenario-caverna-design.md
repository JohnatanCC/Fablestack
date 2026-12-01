# Cenário da caverna: o abismo do Fátuo — design

## Intenção

O modo Sobrevivência acontece numa caverna. Hoje ela é toda desenhada em código (`spike-fisica/src/cave.ts`):
fundo roxo-amarronzado com estalactites, buraco escuro com espinhos e borda vermelha, tochas laranja e cristais.
Vamos trocar tudo por sprites em pixel art, em camadas, como foi feito no cenário do céu.

A caverna é **o abismo do Fátuo**: o submundo de onde vem a montaria de ossos com chama azul. Cenário e
personagens contam a mesma história. O medo vem do fogo azul, dos ossos e dos monstros fossilizados, não de
deixar a tela escura e apagada.

## Objetivos

- Ambientação assustadora e característica, mas **vibrante**: fogo e chamas azul/ciano dão o clima.
- A mesma estética do Fátuo em tudo que tem osso: ossos cor de creme, contorno escuro, chama azul.
- Fantasia em grande escala: caverna enorme ao fundo, com fósseis gigantes de monstros.
- Sensação de profundidade em camadas (2.5D), como o céu.

## Fora do escopo

- Regras da Sobrevivência: o buraco continua em `PIT_Y`, vidas, peças perdidas e eliminação não mudam.
- Sons e música.
- O tema do céu (Corrida e Treino) não muda.

## Antiobjetivos (falhou mesmo que funcione)

- Peças difíceis de ler contra o fundo.
- Cenário escuro, cinza e lamacento ("sem graça" em vez de "assustador").
- Muita coisa piscando ou se mexendo rápido, roubando a atenção do empilhamento.
- Copiar a arte, as cenas ou a cara de outro jogo.

## O que o cenário tem (decidido com o usuário)

De baixo para cima:

1. **Chão do abismo** (onde o mar fica no céu; é onde as peças perdidas caem):
   - **Estacas de pedra** em algumas camadas, espalhadas pelo cenário em profundidades diferentes.
   - **Camada principal: chamas azuis animadas em 7 quadros.** É exceção à regra de 9 a 12 quadros, como o mar
     (5 quadros).
2. **Base das torres:** um pedaço de rocha suspenso por ossos. Substitui a plataforma cinza de hoje e faz o papel
   da ilha do céu.
3. **Fundo:** caverna bem espaçosa.
   - Camadas de **espinhos de osso com fogo azul**.
   - Lá no fundo, **fósseis gigantes de monstros**, bem fantasiosos.
4. **Vida no ar:** **morcegos-esqueleto**, na mesma estética do Fátuo (ossos com chama azul).
5. **Topo:** em vez de estalactites, **a saída da caverna**. Quando a câmera sobe até lá, aparece o lado de fora:
   **céu escuro e sombrio, com fumaça no lugar das nuvens**.

## Conceito visual aprovado

Imagem de referência: `art/cenario/caverna/conceito.webp` (gerada pelo usuário; "se a estética visual for essa
vai ficar impecável"). Ela define a cara do cenário:

- tudo banhado num **filtro azulado**: paredes e rochas em azul-violeta, fundo em azul mais claro e enevoado;
- fósseis gigantes (crânio de dragão, espinha em arco, garra) como silhuetas azuladas e desbotadas ao fundo;
- presas de osso curvas com chama azul na ponta, em fileiras, mais nítidas na frente;
- estacas de pedra roxas em primeiro plano e chamas ciano largas e onduladas no chão, com brilho magenta/vermelho
  por baixo;
- morcegos-esqueleto de osso creme com chama azul;
- no topo, a abertura com céu noturno, lua crescente e fumaça;
- estalactites roxas com cristais ciano emoldurando o topo.

**Correção do usuário:** a plataforma gigante do meio não existe. Cada jogador tem a sua base **pequena** (rocha
roxa de topo plano, sustentada por presas de osso e uma coluna de vértebras, como na imagem, mas na largura da
ilha de cada torre).

**Filtro azulado:** as camadas são geradas já nessa paleta; por código, um véu azul leve por camada de fundo
(em cache) reforça a unidade, sem pintar as peças nem os cavaleiros.

## Propostas minhas (o usuário pode corrigir)

- **Paleta:**
  - paredes em roxo-azulado escuro e saturado;
  - ossos em creme;
  - fogo ciano e azul;
  - um acento vermelho, só no fundo do abismo.
  - Como no céu, as camadas do fundo ficam mais desbotadas e "enevoadas" e as da frente mais fortes, para as
    peças sempre se destacarem.
- **Fósseis:** 2 ou 3 peças grandes, em camadas distantes e com desfoque, como a cordilheira do céu. Exemplos: um
  crânio de dragão, uma espinha dorsal fazendo arco e uma garra.
- **Altura:** a subida da câmera funciona como no céu, só que ao contrário. Embaixo é fechado; ao subir, a boca da
  caverna se abre e mostra o céu de fumaça.
- **Morcegos:** fazem o papel dos pássaros do céu. São poucos, em bandos de 2 ou 3, com bater de asas de 9 a 12
  quadros.

## Restrições

- **Escala única:** 32 px de sprite por bloco do jogo.
- **Estilo:** pixel cartoon, pouco detalhado, consistente entre todos os sprites, como o cenário do céu.
- **Animações:** 9 a 12 quadros. Exceção: chamas do chão com 7.
- **PixelLab:**
  - cada geração só acontece com o OK do usuário, informando o custo antes;
  - orçamento de 200 gerações, 97 já usadas;
  - a chave do `.mcp.json` nunca é exposta nem vai para commit.
- **Desempenho:** igual à regra de `cave.ts` e `scenery.ts`. Tudo que é pesado fica em cache e, por quadro, só há
  `drawImage` e `fillRect`. Nada de gradiente novo por quadro.
- **Personagens e montarias:** não mudam.

## Abordagens consideradas

| Abordagem | Como | Troca |
|---|---|---|
| Igual ao céu | base em código → Pixflux com paleta fixa | mais barata (~12–15 gerações), paleta uniforme; fósseis e ilha tendem a sair simples |
| **Tudo no Pro Flash** (escolhida) | Pro Flash com o Fátuo como imagem de estilo | mais detalhe e cara de "mundo do Fátuo"; ~45–55 gerações; mais difícil manter camadas repetíveis iguais entre si |
| Misto | camadas repetíveis no Pixflux, destaques no Pro Flash | ~30–35 gerações |

**O usuário escolheu tudo no Pro Flash**, com o Fátuo (`public/sprites/fatuo-idle.png`) como imagem de estilo.
Estimativa: de 97 para cerca de 145–150 das 200 gerações.

**Teto da caverna: 60 gerações** (decidido pelo usuário), contando retentativas. Se a conta for estourar,
**o primeiro corte é o terceiro fóssil**: ficam 2 fósseis.

## Lista de sprites

| # | Sprite | Animação |
|---|---|---|
| 1 | Espinhos de osso com fogo, 2 camadas de fundo (faixas que repetem na horizontal) | — |
| 2 | Fósseis gigantes, 2–3 peças | — |
| 3 | Estacas de pedra do chão, algumas variações | — |
| 4 | Chamas azuis do chão (faixa que repete) | 7 quadros |
| 5 | Morcego-esqueleto | 9–12 quadros (bater de asas) |
| 6 | Base das torres: rocha suspensa por ossos | — |
| 7 | Boca da caverna no topo | — |
| 8 | Céu escuro com fumaça | fumaça pode andar por código |

## Decisões técnicas (minhas, a partir do projeto)

- **Câmera e altura:** seguir a mesma mecânica do céu em `scenery.ts`.
  - Chão do abismo, estacas e chamas ficam apoiados no "horizonte" (`PIT_Y`), com o mesmo limite de parallax do
    mar (`pyGround`). Assim não sobem junto e não "inundam" a tela com 4 jogadores.
  - A base das torres fica presa ao mundo, como a ilha.
  - A boca da caverna e o céu de fumaça aparecem pela altitude, como o céu do lado de fora escurece com as
    estrelas.
  - O tamanho final dos sprites grandes só é fixado depois de medir, no jogo, a altura que a Sobrevivência alcança.
- **Faixas que repetem** (espinhos, estacas, chamas): se o Pro Flash não entregar emendas perfeitas, a emenda é
  corrigida por código (fundir as bordas), como foi feito no mar e nas montanhas.
- **Chamas do chão:** um bloco que repete na horizontal. Os 7 quadros fecham o loop prendendo o primeiro e o
  último quadro na animação.
- **Legibilidade:** o critério é o mesmo do céu. As camadas de trás levam névoa e cores desbotadas, e cada etapa é
  conferida com uma captura de tela do jogo com peças empilhadas por cima.

## Fica a cargo de quem construir

- Tamanhos exatos em pixels, fatores de parallax e posições das camadas, seguindo o padrão de `scenery.ts`.
- Quantos sprites de cada tipo e o arranjo das repetições.
- Quais efeitos fazer só por código: brilho das chamas, fumaça andando, voo dos morcegos.
- O que fazer com o código atual de `cave.ts`: o que é substituído e o que é reaproveitado (por exemplo, a poeira
  de pedra e o clarão vermelho da peça perdida).
- A ordem das gerações, sempre pedindo OK antes de cada uma.
