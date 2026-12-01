import { RaceRules } from './race';
import { TrainingRules } from './training';
import { SurvivalRules } from './survival';
import type { GameMode, ModeRules } from './types';

export type { GameMode, Theme, EndReason, MatchResult, ModeRules } from './types';

/** Instância nova a cada chamada (as regras podem guardar estado da partida). */
export function rulesFor(mode: GameMode): ModeRules {
  switch (mode) {
    case 'race': return new RaceRules();
    case 'training': return new TrainingRules();
    case 'survival': return new SurvivalRules();
  }
}
