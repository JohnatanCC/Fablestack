import type { Board } from '../board';
import type { PieceDef } from '../pieces';
import type { Element } from '../spells';
import { listCandidates, type Candidate } from './candidates';
import { score, simulate, type SimResult } from './evaluate';

/** distância mínima (blocos) entre o centro da peça planejada e a borda da ilha */
const ISLAND_MARGIN = 0.5;

export interface RankedPlan {
  c: Candidate;
  r: SimResult;
  s: number;
}

/**
 * Planejador fatiado no tempo: escolhe os candidatos de uma vez (barato) e simula
 * um por vez a cada work(), parando quando o orçamento do quadro acaba.
 */
export class Planner {
  private board: Board | null = null;
  private def: PieceDef | null = null;
  private opts: { enchant: Element | null; soap: boolean } = { enchant: null, soap: false };
  private gemHeight = 0;
  private queue: Candidate[] = [];
  private next = 0;
  private results: RankedPlan[] = [];
  private startCount = 0;
  private slowest = 0;

  start(board: Board, def: PieceDef, opts: { enchant: Element | null; soap: boolean }, n: number, gemHeight: number): void {
    this.board = board;
    this.def = def;
    this.opts = { ...opts };
    this.gemHeight = gemHeight;
    // só jogadas com o centro da peça sobre a ilha: o perfil da nota só enxerga a ilha, então
    // peças penduradas para fora parecem "de graça" na simulação curta e caem depois
    const reach = board.p.islandWidth / 2 - ISLAND_MARGIN;
    this.queue = listCandidates(board, def).filter((c) => Math.abs(c.x) <= reach + 1e-6)
      .sort((a, b) => b.probe - a.probe).slice(0, n);
    this.next = 0;
    this.results = [];
    this.startCount++;
  }

  /** simula candidatos enquanto houver orçamento (sempre ao menos um); true quando terminou */
  work(budgetMs: number): boolean {
    if (this.done) return true;
    const t0 = performance.now();
    do {
      const c = this.queue[this.next++];
      const s0 = performance.now();
      const r = simulate(this.board!, this.def!, c, this.opts);
      this.slowest = Math.max(this.slowest, performance.now() - s0);
      this.results.push({ c, r, s: score(r, this.gemHeight) });
    } while (!this.done && performance.now() - t0 < budgetMs);
    return this.done;
  }

  /** resultados até agora, do melhor para o pior */
  ranked(): RankedPlan[] {
    return [...this.results].sort((a, b) => b.s - a.s);
  }

  get done(): boolean {
    return this.next >= this.queue.length;
  }

  /** quantas vezes start() foi chamado */
  get starts(): number {
    return this.startCount;
  }

  /** a simulação mais lenta já medida (ms) */
  get maxSimMs(): number {
    return this.slowest;
  }
}
