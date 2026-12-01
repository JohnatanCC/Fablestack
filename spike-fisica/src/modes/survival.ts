import type { Params } from '../config';
import { SAFE_WEIGHTS, type Weights } from '../ai/evaluate';
import type { Match, Player } from '../match';
import type { Spell } from '../spells';
import type { MatchResult, ModeRules, Theme } from './types';

export const SURVIVAL_TIME = 150;
export const SURVIVAL_PILE = 66;
export const MAX_LIVES = 3;
export const INVULN_TIME = 1.5;
export const ARCANE_LIFE_INVULN = 3;
export const FINISH_COUNTDOWN = 3;
export const LIFE_SPELL_CHANCE = 0.2;

export interface SurvivorState {
  lives: number;
  invuln: number;
  eliminated: boolean;
  /** segundos restantes da contagem de 3 s (null = não começou) */
  countdown: number | null;
}

/** Sobrevivência: 3 vidas, pilha de 66, 2:30; quem tiver mais peças de pé vence. */
export class SurvivalRules implements ModeRules {
  readonly id = 'survival' as const;
  readonly theme: Theme = 'cave';
  /** pesos da IA segura (SAFE_WEIGHTS): não persegue altura, só evita perder peças */
  aiWeights: Weights = SAFE_WEIGHTS;

  timeLeft = SURVIVAL_TIME;
  states: SurvivorState[] = [];
  /** eliminações já aplicadas (peça descartada) */
  private applied = new Set<number>();

  playerCount(aiCount: 1 | 2 | 3) { return 1 + aiCount; }
  gemHeight(_p: Params) { return Infinity; }

  setup(match: Match) {
    this.timeLeft = SURVIVAL_TIME;
    this.applied.clear();
    this.states = match.players.map(() => ({ lives: MAX_LIVES, invuln: 0, eliminated: false, countdown: null }));
    for (const pl of match.players) {
      const st = this.states[pl.index];
      pl.board.spawnLimit = SURVIVAL_PILE;
      pl.board.onCurseCast = (c) => { this.curseTarget(match, pl)?.board.receiveCurse(c, pl.index); };
      pl.board.onLost = (x, y) => {
        if (match.state !== 'playing') return;
        if (st.invuln > 0 || st.eliminated) return;
        st.lives--;
        st.invuln = INVULN_TIME;
        match.events.push({ type: 'lifeLost', player: pl.index, x, y });
        if (st.lives <= 0) {
          st.lives = 0;
          st.eliminated = true;
          pl.board.cancelPendingCast(); // quem cai não termina de lançar
          match.events.push({ type: 'eliminated', player: pl.index });
        }
      };
      pl.board.onLifeSpell = (arcane) => {
        if (match.state !== 'playing' || st.eliminated) return;
        st.lives = Math.min(MAX_LIVES, st.lives + 1);
        if (arcane) st.invuln = Math.max(st.invuln, ARCANE_LIFE_INVULN);
        match.events.push({ type: 'lifeGained', player: pl.index });
      };
    }
  }

  step(match: Match, dt: number) {
    const players = match.players;
    this.timeLeft -= dt;
    for (const st of this.states) st.invuln = Math.max(0, st.invuln - dt);

    // contagens de 3 s
    const done: number[] = [];
    for (const pl of players) {
      const st = this.states[pl.index];
      if (st.eliminated) continue;
      if (st.countdown === null) {
        if (pl.board.pileDone) {
          st.countdown = FINISH_COUNTDOWN;
          match.events.push({ type: 'countdown', player: pl.index, n: 3 });
        }
        continue;
      }
      const before = Math.ceil(st.countdown);
      st.countdown = Math.max(0, st.countdown - dt);
      const after = Math.ceil(st.countdown);
      if (after !== before && after >= 1) match.events.push({ type: 'countdown', player: pl.index, n: after as 2 | 1 });
      if (st.countdown <= 0) done.push(pl.index);
    }
    // o relógio vence uma contagem que ainda está rodando
    if (done.length > 0 && this.timeLeft > 0) {
      this.finish(match, { winner: this.mostStanding(match, done), reason: 'pile' });
      return;
    }

    // eliminações deste passo
    const fresh: number[] = [];
    for (const pl of players) {
      if (this.states[pl.index].eliminated && !this.applied.has(pl.index)) {
        this.applied.add(pl.index);
        pl.board.discardActive();
        fresh.push(pl.index);
      }
    }
    if (fresh.length > 0) {
      const alive = players.filter((pl) => !this.states[pl.index].eliminated);
      if (alive.length === 0) {
        this.finish(match, { winner: this.mostStanding(match, fresh), reason: 'eliminated' });
      } else if (this.states[0].eliminated) {
        this.finish(match, { winner: null, reason: 'eliminated' });
      } else if (alive.length === 1) {
        this.finish(match, { winner: alive[0].index, reason: 'lastStanding' });
      }
      if (match.state !== 'playing') return;
    }

    // fim do tempo: mais peças de pé; empate → mais vidas; empate de novo → empate
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      const alive = players.filter((pl) => !this.states[pl.index].eliminated);
      const stand = (pl: Player) => pl.board.standingPieces();
      const sorted = [...alive].sort((a, b) =>
        stand(b) - stand(a) || this.states[b.index].lives - this.states[a.index].lives);
      let winner: number | null = null;
      if (sorted.length > 0) {
        const [a, b] = sorted;
        const tie = b && stand(a) === stand(b) && this.states[a.index].lives === this.states[b.index].lives;
        if (!tie) winner = a.index;
      }
      const detail = sorted.length >= 2 ? `${stand(sorted[0])} × ${stand(sorted[1])}` : undefined;
      this.finish(match, { winner, reason: 'time', ...(detail ? { detail } : {}) });
    }
  }

  /** encerra: para o nascimento de peças, descarta as controladas e zera a invulnerabilidade (nada pisca nem cai depois do fim) */
  private finish(match: Match, result: MatchResult) {
    for (const pl of match.players) {
      pl.board.spawnPaused = true;
      pl.board.discardActive();
    }
    for (const st of this.states) st.invuln = 0;
    match.end(result);
  }

  /** entre os candidatos, quem tem mais peças de pé (empate → null) */
  private mostStanding(match: Match, candidates: number[]): number | null {
    let best: number | null = null;
    let bestN = -1;
    let tie = false;
    for (const i of candidates) {
      const n = match.players[i].board.standingPieces();
      if (n > bestN) { best = i; bestN = n; tie = false; } else if (n === bestN) tie = true;
    }
    return tie ? null : best;
  }

  frozen(pl: Player) { return this.states[pl.index]?.eliminated ?? false; }
  receivesMagic(pl: Player) { return !this.frozen(pl); }

  pickSpell(match: Match, pl: Player): Spell | undefined {
    const st = this.states[pl.index];
    const b = pl.board;
    if (st.lives < MAX_LIVES && b.rng() < LIFE_SPELL_CHANCE) {
      return { element: 'life', arcane: b.rng() < match.params.arcaneChance };
    }
    return undefined;
  }

  curseTarget(match: Match, from: Player): Player | null {
    let best: Player | null = null;
    let bestN = -1;
    for (const pl of match.players) {
      if (pl === from || this.states[pl.index].eliminated) continue;
      const n = pl.board.standingPieces();
      if (n > bestN) { best = pl; bestN = n; }
    }
    return best;
  }
}
