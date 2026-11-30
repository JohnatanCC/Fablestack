# Fablestack — Lista de implementações (backlog)

Itens combinados com o jogador e ainda não implementados. Ordem = prioridade sugerida.

## Feito recentemente
- **Música da corrida** — calma em loop, troca (crossfade 1,5 s) para a frenética a 6 blocos da Gema; volta só quando todos caem 9 abaixo; tecla M / botão "Música" no ⚙.

## Próximos

### Regras de jogo a corrigir
- ~~Torre com blocos de água nunca ficava "parada"~~ — corrigido (era uma peça "fantasma" que sobrava na lista depois do feitiço de Água).
- ~~Torre com peça flutuante nunca ficava parada / peças sobre ela não contavam~~ — corrigido (balanço agora só visual; flutuante conta como chão).
- A IA não constrói além da borda da ilha (filtro de segurança) — por isso não aproveita a ilha flutuante da Terra arcana.

### Efeitos sonoros estilo retrô (16-bit, combinando com a trilha)
- Peça: girar, mover, acelerar a queda, assentar (som varia com a força do impacto), batida lateral/rebater (U/I).
- Torre: peça perdida caindo no mar ("splash"), torre desmoronando, peça de carvão virando cinzas.
- Magias: um som por elemento ao lançar (ar, terra, água, fogo) + variação "arcana" mais brilhante; bolha d'água estourando; magia recebida/trocada (relógio de 30 s).
- Maldições: raio, terremoto (ronco grave), sabão, bola de fogo/explosão, nuvem densa, erva daninha, tempestade/chuva, meteoros.
- Gema: aproximação da linha, canalização (som que sobe com o anel), vitória e derrota (jingles curtos).
- Interface: clique de botões, contagem/início da partida.
- Controle de volume separado (música / efeitos) no ⚙.

### Efeitos visuais aprimorados
- Raio da Gema na torre vencedora + desmoronamento mais dramático das outras torres (hoje: só o evento `victory`, sem efeito).
- Partículas mais ricas: poeira de pouso por material (madeira, pedra), faíscas na batida, splash no mar.
- Magias e maldições com mais impacto: brilho/rastro na espada do cavaleiro, aura do elemento na peça encantada, explosões com onda de choque, raio com iluminação da cena.
- Anel de canalização da Gema mais vistoso (partículas subindo para a Gema) e destaque do líder.
- Pequenos "juice": tremida/escala ao assentar, piscar no topo ao bater recorde, textos flutuantes ("+3 blocos", "Perfeito!").
- Conferir tudo no modo pixel (estilo retrô).

## Pendências técnicas registradas
- Ver "Execution notes" em `docs/superpowers/plans/2026-11-30-corrida-base.md` (enquadramento com 3 IAs em 4:3, clarão do raio da IA na visão solo, destroços do desmoronamento, etc.).
- Celular com 1 IA (orçamento da IA por quadro) ainda não verificado num aparelho real.
- Arte final dos personagens e construções no PixelLab.
