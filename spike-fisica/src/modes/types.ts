import type { Params } from '../config';
import type { Weights } from '../ai/evaluate';
import type { Match, Player } from '../match';
import type { Spell } from '../spells';

export type GameMode = 'race' | 'training' | 'survival';
export type Theme = 'sky' | 'cave';
export type EndReason = 'gem' | 'pile' | 'lastStanding' | 'time' | 'eliminated';

/** winner null = empate (ou ninguém) */
export interface MatchResult { winner: number | null; reason: EndReason; detail?: string }

export interface ModeRules {
  readonly id: GameMode;
  readonly theme: Theme;
  /** quantos jogadores a partida tem */
  playerCount(aiCount: 1 | 2 | 3): number;
  /** altura da Gema que as IAs enxergam (Infinity = modo sem Gema) */
  gemHeight(p: Params): number;
  /** pesos da avaliação da IA neste modo (undefined = DEFAULT_WEIGHTS) */
  readonly aiWeights?: Weights;
  /** chamado depois de criar os jogadores (e a cada restart) */
  setup(match: Match): void;
  /** depois de todos os tabuleiros darem o passo; encerra com match.end(...) */
  step(match: Match, dt: number): void;
  /** tabuleiro parado: não roda física nem lê controle */
  frozen(pl: Player): boolean;
  /** recebe feitiço/maldição no relógio global */
  receivesMagic(pl: Player): boolean;
  /** feitiço escolhido pela regra; undefined = sorteio normal de Spells.grant() */
  pickSpell(match: Match, pl: Player): Spell | undefined;
  curseTarget(match: Match, from: Player): Player | null;
}
