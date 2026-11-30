import type { Board, Input } from './board';
import type { Controls } from './input';

export interface Controller {
  poll(dt: number, board: Board): Input;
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
