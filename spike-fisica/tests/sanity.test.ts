import { describe, it, expect } from 'vitest';
import { Game, type Input } from '../src/game';
import { DEFAULTS } from '../src/config';

describe('Game sanity', () => {
  it('spawns a piece after stepping with no input', () => {
    const game = new Game({ ...DEFAULTS });
    const input: Input = {
      moveLeft: false,
      moveRight: false,
      rotateCW: false,
      rotateCCW: false,
      softDrop: false,
      pushLeft: false,
      pushRight: false,
      cast: false,
      curse: false,
    };
    const dt = 1 / 60;
    for (let i = 0; i < 120; i++) game.step(dt, input);
    expect(game.active).not.toBeNull();
  });
});
