import { describe, it, expect } from 'vitest';
import { Board, type Input } from '../src/board';
import { DEFAULTS } from '../src/config';
import { PIECES } from '../src/pieces';
import { isPerfect, RecordTracker } from '../src/feedback';

const NONE: Input = {
  moveLeft: false, moveRight: false, rotateCW: false, rotateCCW: false,
  softDrop: false, pushLeft: false, pushRight: false, cast: false,
};
const DT = 1 / 60;
const O = PIECES.find((p) => p.name === 'O')!;

function crateOnIsland() {
  const b = new Board({ ...DEFAULTS });
  b.spawnPaused = true;
  const body = b.createPieceBody(O, 0, 1.2);
  body.setUserData({ kind: 'piece', def: O, state: 'placed' });
  b.addPlaced(body);
  for (let i = 0; i < 240; i++) b.step(DT, NONE);
  return { b, body };
}

describe('isPerfect', () => {
  it('true for a flat crate resting on the island', () => {
    const { b, body } = crateOnIsland();
    expect(isPerfect(b, body)).toBe(true);
  });
  it('false when tilted 5 degrees', () => {
    const { b, body } = crateOnIsland();
    body.setAngle((5 * Math.PI) / 180);
    expect(isPerfect(b, body)).toBe(false);
  });
  it('false when hanging over the edge', () => {
    const b = new Board({ ...DEFAULTS });
    b.spawnPaused = true;
    const body = b.createPieceBody(O, DEFAULTS.islandWidth / 2 + 0.2, 0.5);
    body.setUserData({ kind: 'piece', def: O, state: 'placed' });
    b.addPlaced(body);
    expect(isPerfect(b, body)).toBe(false);
  });
  it('false while still moving', () => {
    const { b, body } = crateOnIsland();
    body.setLinearVelocity({ x: 0.5, y: 0 });
    expect(isPerfect(b, body)).toBe(false);
  });
});

describe('RecordTracker', () => {
  it('is silent below 4 and fires at each +1 step', () => {
    const r = new RecordTracker();
    expect(r.update(3)).toBe(false);
    expect(r.update(3.9)).toBe(false);
    expect(r.update(4)).toBe(true);
    expect(r.update(4)).toBe(false);
    expect(r.update(4.6)).toBe(false);
    expect(r.update(5)).toBe(true);
    expect(r.update(6.2)).toBe(true);
    expect(r.update(6.9)).toBe(false);
  });
  it('reset starts over', () => {
    const r = new RecordTracker();
    r.update(7);
    r.reset();
    expect(r.update(4)).toBe(true);
  });
});
