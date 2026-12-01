# Fablestack — Lista de implementações (backlog)

Itens combinados com o jogador e ainda não implementados. Ordem = prioridade sugerida.

## Feito recentemente
- **Modo Sobrevivência** — relógio de 2:30, pilha de 66 peças, 3 vidas (peça no buraco custa 1, 1,5 s de invulnerabilidade), contagem 3-2-1 ao terminar a pilha, último de pé, desempate por peças de pé; magia de Vida; IA segura (perde ~1 vida por partida na bancada); caverna com buraco de espinhos, tochas e ilhas de pedra; relógio e cartões com corações; sons de perder/ganhar vida e tique da contagem.
- **Regras por modo** — Corrida, Treino e Sobrevivência em `src/modes/`; a Corrida ficou com o mesmo comportamento (bancada idêntica).
- **Lobby** — escolha de modo, IAs e dificuldade antes da partida, lembra a última escolha; "Jogar de novo" e "Menu" no fim; "Menu" no ⚙.
- **Otimização de desempenho** — resolução do canvas limitada (~2,1 M pixels) com escala automática (cai até 60% se o jogo pesar, volta quando sobra folga); corpo das peças e céu desenhados uma vez e reaproveitados; HUD e barra da corrida sem recálculo de layout por quadro; animações CSS só em transform/opacity. Medido: GPU −72%, p95 36 → 17 ms.
- **Sons retrô sintetizados** — 27 sons, máx. 12 vozes, prioridade sua > IAs, IAs a ×0,35 com pan pela ilha; volume e mudo de efeitos no ⚙.
- **Efeitos visuais** — anéis de choque, splash no mar, poeira por material, faíscas, raio da Gema na vitória, rastro da espada, partículas de canalização, "Perfeito!" e "Novo recorde!".
- **Música da corrida** — calma em loop, troca (crossfade 1,5 s) para a frenética a 6 blocos da Gema; volta só quando todos caem 9 abaixo; tecla M / botão "Música" no ⚙.

## Próximos

### Regras de jogo a corrigir
- ~~Torre com blocos de água nunca ficava "parada"~~ — corrigido (era uma peça "fantasma" que sobrava na lista depois do feitiço de Água).
- ~~Torre com peça flutuante nunca ficava parada / peças sobre ela não contavam~~ — corrigido (balanço agora só visual; flutuante conta como chão).
- A IA não constrói além da borda da ilha (filtro de segurança) — por isso não aproveita a ilha flutuante da Terra arcana.

### Sobrevivência (a ajustar depois de jogar)
- IA difícil varia muito entre partidas (0,6 a 1,6 vida perdida): torre alta desaba depois da maldição dos 2:00. Ideia: planejador que testa a torre contra um abalo.
- Música começa no primeiro toque no lobby, antes do "Jogar".

### Ajustes de som e efeitos (depois de o jogador testar)
- Ajustar timbre/volume das receitas de som de ouvido — incluindo os novos da Sobrevivência: perder vida, ganhar vida e tique da contagem.
- Som de perder a última vida não toca (a partida acaba no mesmo instante).
- Intensidade dos efeitos: rastro da espada e partículas de canalização estão sutis.
- Ideias que ficaram de fora desta rodada: aura do elemento na peça encantada, raio com iluminação da cena, destaque do líder, "+3 blocos", contagem/início da partida.

## Pendências técnicas registradas
- Ver "Execution notes" em `docs/superpowers/plans/2026-11-30-corrida-base.md` (enquadramento com 3 IAs em 4:3, clarão do raio da IA na visão solo, destroços do desmoronamento, etc.).
- Celular com 1 IA (orçamento da IA por quadro) ainda não verificado num aparelho real — incluindo áudio (desbloqueio no iPhone) e a escala automática de resolução.
- Arte final dos personagens e construções no PixelLab.
