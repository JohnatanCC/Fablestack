import { riderFor } from './sprites';
import { drawHead } from './knight';
import type { Match } from './match';

const HEAD = 28; // lado do canvas de cada cabeça, em px CSS
const TOP = 22; // início da trilha (abaixo do ícone da Gema), em px

/** Barra vertical à direita: uma cabeça por jogador, subindo conforme a torre cresce. */
export class RaceBar {
  private heads: HTMLCanvasElement[] = [];
  /** último deslocamento aplicado a cada cabeça (px, arredondado) */
  private headY: number[] = [];
  private key = '';
  private visible: boolean | null = null;
  /**
   * altura da barra em px CSS, guardada pelo ResizeObserver (que também avisa quando ela sai do
   * display:none). Nada de ler clientHeight a cada quadro, que força layout.
   */
  private height = 0;

  constructor(private root: HTMLElement) {
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver((entries) => {
        for (const e of entries) this.height = e.contentRect.height;
      }).observe(root);
    }
  }

  update(match: Match, gemHeight: number) {
    const race = match.mode === 'race';
    if (race !== this.visible) {
      this.visible = race;
      this.root.classList.toggle('hidden', !race);
    }
    if (!race) return;
    this.sync(match);
    const h = Math.max(1, this.height - TOP);
    for (const pl of match.players) {
      const f = Math.min(1, Math.max(0, pl.board.towerTop / gemHeight));
      // topo da trilha = Gema; a cabeça fica centrada no ponto (só transform: sem layout)
      const y = Math.round((TOP + (1 - f) * h - HEAD / 2) * 2) / 2;
      if (y === this.headY[pl.index]) continue;
      this.headY[pl.index] = y;
      this.heads[pl.index].style.transform = `translateY(${y}px)`;
    }
  }

  /** recria as cabeças quando os jogadores mudam (desenhadas uma vez) */
  private sync(match: Match) {
    // inclui se o sprite do cavaleiro já carregou: quando carregar, as cabeças são redesenhadas
    const key = match.players.map((p) => p.animal + (riderFor(p.animal) ? '*' : '')).join(',');
    if (key === this.key) return;
    this.key = key;
    this.heads.forEach((c) => c.remove());
    this.headY = [];
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.heads = match.players.map((pl) => {
      const c = document.createElement('canvas');
      c.width = c.height = Math.round(HEAD * dpr);
      if (pl.human) c.classList.add('me');
      const g = c.getContext('2d')!;
      drawHead(g, pl.animal, c.width / 2, c.height / 2, c.width * 0.36);
      this.root.appendChild(c);
      return c;
    });
  }
}
