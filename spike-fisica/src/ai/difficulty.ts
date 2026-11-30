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
  /** chance de ignorar uma decisão de magia naquela janela */
  spellSkip: number;
}

export const DIFFICULTY: Record<Difficulty, DifficultyProfile> = {
  easy: { reaction: 0.6, candidates: 8, pickWeights: [0.6, 0.25, 0.15], softDrop: false, budgetMs: 1.5, spellSkip: 0.5 },
  normal: { reaction: 0.35, candidates: 16, pickWeights: [0.85, 0.15], softDrop: true, budgetMs: 3, spellSkip: 0.15 },
  hard: { reaction: 0.15, candidates: 28, pickWeights: [1], softDrop: true, budgetMs: 5, spellSkip: 0 },
};
