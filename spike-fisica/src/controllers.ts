import type { Board, Input } from './board';
import type { Controls } from './input';

export type Difficulty = 'easy' | 'normal' | 'hard';

/** O que um controlador enxerga da partida além do próprio tabuleiro */
export interface MatchView {
  opponents: Board[];
  gemHeight: number;
  /** segundos até o relógio mágico compartilhado trocar a magia */
  timeToSwap: number;
}

export interface Controller {
  poll(dt: number, board: Board, ctx: MatchView): Input;
}

export const EMPTY_INPUT: Input = {
  moveLeft: false, moveRight: false, rotateCW: false, rotateCCW: false,
  softDrop: false, pushLeft: false, pushRight: false, cast: false,
};

export class HumanController implements Controller {
  constructor(private controls: Controls) {}
  poll(dt: number): Input {
    return this.controls.poll(dt);
  }
}

/** IA mínima: deixa as peças caírem e lança toda magia assim que a recebe */
export class DropAI implements Controller {
  poll(_dt: number, board: Board): Input {
    return { ...EMPTY_INPUT, cast: !!(board.spells.slot || board.curses.slot) };
  }
}
