import { Board } from './board';
import type { Params } from './config';
import { EMPTY_INPUT, type Controller, type Difficulty, type MatchView } from './controllers';
import { rulesFor } from './modes';
import type { SurvivalRules } from './modes/survival';
import type { GameMode, MatchResult, ModeRules, Theme } from './modes/types';

export type Animal = 'cat' | 'fox' | 'rabbit' | 'bear';
const AI_ANIMALS: Animal[] = ['fox', 'rabbit', 'bear'];

export interface Player {
  index: number;
  board: Board;
  controller: Controller;
  animal: Animal;
  human: boolean;
  channel: number;
}

export interface MatchConfig {
  mode: GameMode;
  aiCount: 1 | 2 | 3;
  difficulty: Difficulty;
}

export type MatchEvent =
  | { type: 'victory'; winner: number }
  | { type: 'ended'; result: MatchResult }
  | { type: 'lifeLost'; player: number; x: number; y: number }
  | { type: 'lifeGained'; player: number }
  | { type: 'countdown'; player: number; n: 3 | 2 | 1 }
  | { type: 'eliminated'; player: number };

export const ISLAND_SPACING = 20;
export const CHANNEL_TIME = 3;
export const SPELLS_PER_CURSE = 3;

export class Match {
  players: Player[] = [];
  state: 'playing' | 'ended' = 'playing';
  winner: Player | null = null;
  result: MatchResult | null = null;
  rules!: ModeRules;
  magicCharge = 0;
  spellsSinceCurse = 0;
  events: MatchEvent[] = [];

  constructor(
    private p: Params,
    private cfg: MatchConfig,
    private humanController: Controller,
    private makeAI: (index: number, difficulty: Difficulty) => Controller,
  ) {
    this.build();
  }

  get mode(): GameMode {
    return this.cfg.mode;
  }

  get theme(): Theme {
    return this.rules.theme;
  }

  get survival(): SurvivalRules | null {
    return this.rules.id === 'survival' ? (this.rules as SurvivalRules) : null;
  }

  get params(): Params {
    return this.p;
  }

  get aiCount(): 1 | 2 | 3 {
    return this.cfg.aiCount;
  }

  get human(): Player {
    return this.players[0];
  }

  get magicRatio(): number {
    return Math.min(1, this.magicCharge / this.p.spellInterval);
  }

  get nextIsCurse(): boolean {
    return this.spellsSinceCurse >= SPELLS_PER_CURSE;
  }

  private build() {
    this.players = [];
    this.rules = rulesFor(this.cfg.mode);
    const count = this.rules.playerCount(this.cfg.aiCount);
    for (let i = 0; i < count; i++) {
      const player: Player = {
        index: i,
        board: new Board(this.p),
        controller: i === 0 ? this.humanController : this.makeAI(i, this.cfg.difficulty),
        animal: i === 0 ? 'cat' : AI_ANIMALS[i - 1],
        human: i === 0,
        channel: 0,
      };
      this.players.push(player);
    }
    this.rules.setup(this);
  }

  restart(cfg?: MatchConfig) {
    if (cfg) this.cfg = cfg;
    this.build();
    this.thinkTurn = 0;
    this.magicCharge = 0;
    this.spellsSinceCurse = 0;
    this.state = 'playing';
    this.winner = null;
    this.result = null;
    this.events = [];
  }

  /**
   * Rodízio de quem pensa: no máximo um controlador do rodízio (os que têm wantsToThink)
   * roda o planejador por quadro, para o quadro do humano nunca travar com várias IAs.
   */
  private thinkTurn = 0;

  private pickThinker(): Player | null {
    const n = this.players.length;
    for (let k = 0; k < n; k++) {
      const pl = this.players[(this.thinkTurn + k) % n];
      if (this.rules.frozen(pl)) continue; // congelado não pensa
      if (pl.controller.wantsToThink?.()) {
        this.thinkTurn = (pl.index + 1) % n;
        return pl;
      }
    }
    return null;
  }

  /**
   * Um passo fixo da partida. `think` diz se este passo dá a vez de pensar a uma IA: o laço do
   * navegador roda vários passos por quadro desenhado quando atrasa, e só o primeiro pensa
   * (um orçamento por quadro desenhado). Testes e bancada sem tela chamam step() uma vez por
   * quadro simulado e deixam o padrão (pensa em todo passo).
   */
  step(dt: number, opts: { think?: boolean } = {}) {
    const playing = this.state === 'playing';
    const thinker = playing && opts.think !== false ? this.pickThinker() : null;
    for (const pl of this.players) {
      const ctx: MatchView = {
        opponents: this.players.filter((o) => o !== pl).map((o) => o.board),
        gemHeight: this.rules.gemHeight(this.p),
        weights: this.rules.aiWeights,
        timeToSwap: this.p.spellInterval - this.magicCharge,
        mayThink: pl.controller.wantsToThink ? pl === thinker : true,
      };
      if (this.rules.frozen(pl)) continue;
      pl.board.step(dt, playing ? pl.controller.poll(dt, pl.board, ctx) : EMPTY_INPUT);
    }
    if (!playing) return;
    this.rules.step(this, dt);
    if (this.state !== 'playing') return;
    this.magicCharge += dt;
    if (this.magicCharge >= this.p.spellInterval) {
      this.magicCharge = 0;
      const receivers = this.players.filter((pl) => this.rules.receivesMagic(pl));
      for (const pl of receivers) {
        pl.board.spells.slot = null;
        pl.board.curses.slot = null;
      }
      if (this.nextIsCurse) {
        for (const pl of receivers) pl.board.curses.grant();
        this.spellsSinceCurse = 0;
      } else {
        for (const pl of receivers) pl.board.spells.grant(this.rules.pickSpell(this, pl));
        this.spellsSinceCurse++;
      }
    }
  }

  /** Encerra a partida (chamado pelas regras do modo). */
  end(result: MatchResult) {
    this.state = 'ended';
    // magia lançada e ainda não disparada não cai em ninguém depois do fim
    for (const pl of this.players) pl.board.cancelPendingCast();
    this.winner = result.winner === null ? null : this.players[result.winner];
    this.result = result;
    this.events.push({ type: 'ended', result });
  }

  curseTarget(from: Player): Player | null {
    return this.rules.curseTarget(this, from);
  }

  islandX(index: number): number {
    return index * ISLAND_SPACING;
  }
}
