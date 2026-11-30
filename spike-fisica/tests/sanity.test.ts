import { describe, it, expect } from 'vitest';
import { Board, type Input } from '../src/board';
import { DEFAULTS } from '../src/config';

describe('Board sanity', () => {
  it('spawns a piece after stepping with no input', () => {
    const game = new Board({ ...DEFAULTS });
    const input: Input = {
      moveLeft: false,
      moveRight: false,
      rotateCW: false,
      rotateCCW: false,
      softDrop: false,
      pushLeft: false,
      pushRight: false,
      cast: false,
    };
    const dt = 1 / 60;
    for (let i = 0; i < 120; i++) game.step(dt, input);
    expect(game.active).not.toBeNull();
  });
});
