import type { Params } from '../config';
import type { Match, Player } from '../match';
import type { Spell } from '../spells';
import type { ModeRules, Theme } from './types';

/** Treino: um jogador, maldição na própria torre, nunca termina. */
export class TrainingRules implements ModeRules {
  readonly id = 'training' as const;
  readonly theme: Theme = 'sky';

  playerCount(_aiCount: 1 | 2 | 3) { return 1; }
  gemHeight(p: Params) { return p.gemHeight; }

  // maldição lançada cai na própria torre: padrão do Board (onCurseCast)
  setup(_match: Match) {}
  step(_match: Match, _dt: number) {}

  frozen(_pl: Player) { return false; }
  receivesMagic(_pl: Player) { return true; }
  pickSpell(_match: Match, _pl: Player): Spell | undefined { return undefined; }
  curseTarget(_match: Match, from: Player): Player | null { return from; }
}
