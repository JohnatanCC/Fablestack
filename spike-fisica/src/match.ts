import { Board } from './board';
import type { Params } from './config';
import { EMPTY_INPUT, type Controller, type Difficulty, type MatchView } from './controllers';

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
  mode: 'race' | 'training';
  aiCount: 1 | 2 | 3;
  difficulty: Difficulty;
}

export type MatchEvent = { type: 'victory'; winner: number };

export const ISLAND_SPACING = 20;
export const CHANNEL_TIME = 3;
export const SPELLS_PER_CURSE = 3;

export class Match {
  players: Player[] = [];
  state: 'playing' | 'ended' = 'playing';
  winner: Player | null = null;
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

  get mode(): 'race' | 'training' {
    return this.cfg.mode;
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
    const count = this.cfg.mode === 'training' ? 1 : 1 + this.cfg.aiCount;
    for (let i = 0; i < count; i++) {
      const player: Player = {
        index: i,
        board: new Board(this.p),
        controller: i === 0 ? this.humanController : this.makeAI(i, this.cfg.difficulty),
        animal: i === 0 ? 'cat' : AI_ANIMALS[i - 1],
        human: i === 0,
        channel: 0,
      };
      if (this.cfg.mode === 'race') {
        player.board.onCurseCast = (c) => { this.curseTarget(player)?.board.receiveCurse(c); };
      }
      this.players.push(player);
    }
  }

  restart(cfg?: MatchConfig) {
    if (cfg) this.cfg = cfg;
    this.build();
    this.thinkTurn = 0;
    this.magicCharge = 0;
    this.spellsSinceCurse = 0;
    this.state = 'playing';
    this.winner = null;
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
        gemHeight: this.p.gemHeight,
        timeToSwap: this.p.spellInterval - this.magicCharge,
        mayThink: pl.controller.wantsToThink ? pl === thinker : true,
      };
      pl.board.step(dt, playing ? pl.controller.poll(dt, pl.board, ctx) : EMPTY_INPUT);
    }
    if (!playing) return;
    if (this.cfg.mode === 'race') this.updateGem();
    if (this.state !== 'playing') return;
    this.magicCharge += dt;
    if (this.magicCharge >= this.p.spellInterval) {
      this.magicCharge = 0;
      for (const pl of this.players) {
        pl.board.spells.slot = null;
        pl.board.curses.slot = null;
      }
      if (this.nextIsCurse) {
        for (const pl of this.players) pl.board.curses.grant();
        this.spellsSinceCurse = 0;
      } else {
        for (const pl of this.players) pl.board.spells.grant();
        this.spellsSinceCurse++;
      }
    }
  }

  private updateGem() {
    for (const pl of this.players) {
      const atGem = pl.board.towerTop >= this.p.gemHeight;
      pl.board.spawnPaused = atGem;
      pl.channel = atGem ? Math.min(pl.board.stableTime, CHANNEL_TIME) : 0;
      if (pl.channel >= CHANNEL_TIME) {
        this.state = 'ended';
        this.winner = pl;
        this.events.push({ type: 'victory', winner: pl.index });
        for (const other of this.players) {
          other.board.spawnPaused = true;
          if (other !== pl) other.board.shatter();
        }
        return;
      }
    }
  }

  curseTarget(from: Player): Player | null {
    let best: Player | null = null;
    for (const pl of this.players) {
      if (pl === from) continue;
      if (!best || pl.board.towerTop > best.board.towerTop) best = pl;
    }
    return best;
  }

  islandX(index: number): number {
    return index * ISLAND_SPACING;
  }
}
