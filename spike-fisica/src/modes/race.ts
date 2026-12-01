import type { Params } from '../config';
import { CHANNEL_TIME, type Match, type Player } from '../match';
import type { Spell } from '../spells';
import type { ModeRules, Theme } from './types';

/** Corrida: primeiro a canalizar a Gema (torre estável na altura dela) vence. */
export class RaceRules implements ModeRules {
  readonly id = 'race' as const;
  readonly theme: Theme = 'sky';

  playerCount(aiCount: 1 | 2 | 3) { return 1 + aiCount; }
  gemHeight(p: Params) { return p.gemHeight; }

  setup(match: Match) {
    for (const pl of match.players) {
      pl.board.onCurseCast = (c) => { this.curseTarget(match, pl)?.board.receiveCurse(c, pl.index); };
    }
  }

  step(match: Match, _dt: number) {
    for (const pl of match.players) {
      const atGem = pl.board.towerTop >= match.params.gemHeight;
      pl.board.spawnPaused = atGem;
      pl.channel = atGem ? Math.min(pl.board.stableTime, CHANNEL_TIME) : 0;
      if (pl.channel >= CHANNEL_TIME) {
        match.events.push({ type: 'victory', winner: pl.index });
        for (const other of match.players) {
          other.board.spawnPaused = true;
          if (other !== pl) other.board.shatter();
        }
        match.end({ winner: pl.index, reason: 'gem' });
        return;
      }
    }
  }

  frozen(_pl: Player) { return false; }
  receivesMagic(_pl: Player) { return true; }
  pickSpell(_match: Match, _pl: Player): Spell | undefined { return undefined; }

  curseTarget(match: Match, from: Player): Player | null {
    let best: Player | null = null;
    for (const pl of match.players) {
      if (pl === from) continue;
      if (!best || pl.board.towerTop > best.board.towerTop) best = pl;
    }
    return best;
  }
}
