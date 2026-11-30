import { drawHead } from './knight';
import type { Match } from './match';

const HEAD = 28; // lado do canvas de cada cabeça, em px CSS
const TOP = 22; // início da trilha (abaixo do ícone da Gema), em px

/** Barra vertical à direita: uma cabeça por jogador, subindo conforme a torre cresce. */
export class RaceBar {
  private track: HTMLElement;
  private heads: HTMLCanvasElement[] = [];
  private key = '';

  constructor(private root: HTMLElement) {
    this.track = root.querySelector('.track') as HTMLElement;
  }

  update(match: Match, gemHeight: number) {
    const race = match.mode === 'race';
    this.root.classList.toggle('hidden', !race);
    if (!race) return;
    this.sync(match);
    const h = Math.max(1, this.root.clientHeight - TOP);
    for (const pl of match.players) {
      const f = Math.min(1, Math.max(0, pl.board.towerTop / gemHeight));
      // topo da trilha = Gema; a cabeça fica centrada no ponto
      this.heads[pl.index].style.top = `${TOP + (1 - f) * h - HEAD / 2}px`;
    }
  }

  /** recria as cabeças quando os jogadores mudam (desenhadas uma vez) */
  private sync(match: Match) {
    const key = match.players.map((p) => p.animal).join(',');
    if (key === this.key) return;
    this.key = key;
    this.heads.forEach((c) => c.remove());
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
