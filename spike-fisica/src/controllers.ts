import type { Board, Input } from './board';
import type { Controls } from './input';
import type { Weights } from './ai/evaluate';

export type Difficulty = 'easy' | 'normal' | 'hard';

/** O que um controlador enxerga da partida além do próprio tabuleiro */
export interface MatchView {
  opponents: Board[];
  gemHeight: number;
  /** pesos de nota da IA neste modo (ausente = DEFAULT_WEIGHTS) */
  weights?: Weights;
  /** segundos até o relógio mágico compartilhado trocar a magia */
  timeToSwap: number;
  /**
   * se o controlador pode gastar tempo planejando neste quadro (a partida deixa só uma IA
   * pensar por quadro). Ausente = pode.
   */
  mayThink?: boolean;
}

export interface Controller {
  poll(dt: number, board: Board, ctx: MatchView): Input;
  /**
   * tem planejamento pendente e quer a vez de pensar. Controladores sem este método ficam
   * fora do rodízio e sempre recebem mayThink = true.
   */
  wantsToThink?(): boolean;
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
