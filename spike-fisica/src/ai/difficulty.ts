import type { Difficulty } from '../controllers';

export interface DifficultyProfile {
  /** segundos entre escolher o plano e começar a obedecer a ele */
  reaction: number;
  /** quantos candidatos simular por plano */
  candidates: number;
  /** chance de escolher o 1º, 2º, 3º... melhor plano */
  pickWeights: number[];
  softDrop: boolean;
  /** tempo de planejamento por quadro (ms) */
  budgetMs: number;
  /** o mesmo orçamento em passos de simulação (modo determinístico: testes e bancada) */
  budgetSteps: number;
  /** chance de ignorar uma decisão de magia naquela janela */
  spellSkip: number;
}

export const DIFFICULTY: Record<Difficulty, DifficultyProfile> = {
  easy: { reaction: 0.6, candidates: 8, pickWeights: [0.6, 0.25, 0.15], softDrop: false, budgetMs: 4, budgetSteps: 16, spellSkip: 0.5 },
  normal: { reaction: 0.35, candidates: 16, pickWeights: [0.85, 0.15], softDrop: true, budgetMs: 7, budgetSteps: 28, spellSkip: 0.15 },
  hard: { reaction: 0.15, candidates: 28, pickWeights: [1], softDrop: true, budgetMs: 9, budgetSteps: 36, spellSkip: 0 },
};

/**
 * Qual dos n melhores planos (0 = o melhor) um sorteio roll ∈ [0, 1) escolhe segundo os pesos.
 * Pesos além de n são ignorados (renormaliza sobre os que existem).
 */
export function pickIndex(weights: number[], n: number, roll: number): number {
  const w = weights.slice(0, Math.max(1, n));
  const total = w.reduce((s, v) => s + v, 0);
  let r = roll * total;
  let i = 0;
  while (i < w.length - 1 && r >= w[i]) r -= w[i++];
  return i;
}
