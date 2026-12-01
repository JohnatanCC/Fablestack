import type { Board } from '../board';
import type { PieceDef } from '../pieces';
import type { Element } from '../spells';
import { listCandidates, type Candidate } from './candidates';
import { DEFAULT_WEIGHTS, score, Simulation, type SimResult, type Weights } from './evaluate';
import { cloneBoard } from './snapshot';

/** distância mínima (blocos) entre o centro da peça planejada e a borda da ilha */
const ISLAND_MARGIN = 0.5;

/** orçamento de um work(): milissegundos de relógio ou passos de física da simulação */
export type PlanBudget = { ms: number } | { steps: number };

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
  private weights: Weights = DEFAULT_WEIGHTS;
  private queue: Candidate[] = [];
  private next = 0;
  private results: RankedPlan[] = [];
  private startCount = 0;
  private slowest = 0;
  /** simulação em andamento (pode atravessar vários work()) e o tempo já gasto nela */
  private current: Simulation | null = null;
  private currentMs = 0;
  private stepTotal = 0;

  start(board: Board, def: PieceDef, opts: { enchant: Element | null; soap: boolean }, n: number, gemHeight: number,
    weights: Weights = DEFAULT_WEIGHTS): void {
    this.def = def;
    this.opts = { ...opts };
    this.gemHeight = gemHeight;
    this.weights = weights;
    // só jogadas com o centro da peça sobre a ilha: o perfil da nota só enxerga a ilha, então
    // peças penduradas para fora parecem "de graça" na simulação curta e caem depois
    const reach = board.p.islandWidth / 2 - ISLAND_MARGIN;
    this.queue = listCandidates(board, def).filter((c) => Math.abs(c.x) <= reach + 1e-6)
      .sort((a, b) => b.probe - a.probe).slice(0, n);
    // retrato congelado da torre neste instante: todos os candidatos do plano são simulados a
    // partir dele (mesma torre, mesma altura de base), mesmo que a simulação atravesse vários
    // quadros e a torre real se mexa nesse meio-tempo. Nunca é alterado: cada Simulation
    // clona dele o seu próprio mundo.
    this.board = this.queue.length ? cloneBoard(board) : null;
    this.next = 0;
    this.current = null;
    this.results = [];
    this.startCount++;
  }

  /**
   * avança as simulações até o orçamento acabar (sempre ao menos um passo de física); uma
   * simulação longa continua no próximo work(). true quando todos os candidatos terminaram
   */
  work(budget: number | PlanBudget): boolean {
    if (this.done) return true;
    const b = typeof budget === 'number' ? { ms: budget } : budget;
    // orçamento por relógio (jogo) ou por passos de física (determinístico: testes e bancada)
    const deadline = 'ms' in b ? performance.now() + b.ms : Infinity;
    let stepsLeft = 'steps' in b ? Math.max(1, Math.floor(b.steps)) : Infinity;
    do {
      const c = this.queue[this.next];
      const s0 = performance.now();
      if (!this.current) {
        this.current = new Simulation(this.board!, this.def!, c, this.opts);
        this.currentMs = 0;
      }
      const before = this.current.steps;
      const finished = this.current.advance(deadline, stepsLeft);
      const used = this.current.steps - before;
      stepsLeft -= used;
      this.stepTotal += used;
      this.currentMs += performance.now() - s0;
      if (finished) {
        const r = this.current.result();
        this.slowest = Math.max(this.slowest, this.currentMs);
        this.results.push({ c, r, s: score(r, this.gemHeight, this.weights) });
        this.current = null;
        this.next++;
      }
    } while (!this.done && stepsLeft > 0 && performance.now() < deadline);
    return this.done;
  }

  /** passos de física simulados desde a criação do planejador */
  get steps(): number {
    return this.stepTotal;
  }

  /** resultados até agora, do melhor para o pior */
  ranked(): RankedPlan[] {
    return [...this.results].sort((a, b) => b.s - a.s);
  }

  /** o candidato de melhor sondagem geométrica do plano atual (sem simulação), ou null */
  get bestProbe(): Candidate | null {
    return this.queue[0] ?? null;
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
