import { describe, it, expect } from 'vitest';
import { Board, type Input } from '../../src/board';
import { DEFAULTS } from '../../src/config';
import { PIECES } from '../../src/pieces';
import { listCandidates, topCandidates } from '../../src/ai/candidates';

const NONE: Input = {
  moveLeft: false, moveRight: false, rotateCW: false, rotateCCW: false,
  softDrop: false, pushLeft: false, pushRight: false, cast: false,
};
const def = (n: string) => PIECES.find((p) => p.name === n)!;

function emptyBoard() {
  const b = new Board({ ...DEFAULTS });
  b.spawnPaused = true;
  return b;
}

describe('candidates', () => {
  it('covers every reachable x and needed rotation', () => {
    const b = emptyBoard();
    const lim = b.p.islandWidth / 2 + 3;
    const o = listCandidates(b, def('O'));
    expect(new Set(o.map((c) => c.rot))).toEqual(new Set([0]));
    const xs = o.map((c) => c.x);
    expect(Math.min(...xs)).toBeCloseTo(-lim);
    expect(Math.max(...xs)).toBeCloseTo(lim);
    const i = listCandidates(b, def('I'));
    expect(new Set(i.map((c) => c.rot))).toEqual(new Set([0, 1]));
  });

  it('support is 1 on the flat island and 0 over the sea', () => {
    const b = emptyBoard();
    const o = listCandidates(b, def('O'));
    const mid = o.find((c) => c.x === 0)!;
    expect(mid.support).toBe(1);
    expect(mid.landY).toBeCloseTo(1, 1);
    const far = o.find((c) => c.x === b.p.islandWidth / 2 + 3)!;
    expect(far.support).toBe(0);
    expect(far.probe).toBeLessThan(-50);
  });

  it('overhang has partial support', () => {
    const b = emptyBoard();
    b.stressTower(1);
    for (let k = 0; k < 60; k++) b.step(1 / 60, NONE);
    // I is vertical at rot 0 in this game; rot 1 is the horizontal one
    const c = listCandidates(b, def('I')).find((q) => q.rot === 1 && q.x === 2.5)!;
    expect(c.support).toBeGreaterThan(0);
    expect(c.support).toBeLessThan(1);
  });

  it('pre-ranking prefers full support', () => {
    const b = emptyBoard();
    const top = topCandidates(b, def('O'), 5);
    expect(top).toHaveLength(5);
    for (const c of top) expect(c.support).toBe(1);
  });

  it('detects an off-grid neighbour edge under a column', () => {
    const b = emptyBoard();
    const o = def('O');
    const body = b.createPieceBody(o, 0.3, 1.01);
    body.setUserData({ kind: 'piece', def: o, state: 'placed' });
    b.addPlaced(body);
    for (let k = 0; k < 90; k++) b.step(1 / 60, NONE);
    const c = listCandidates(b, def('I')).find((q) => q.rot === 0 && q.x === 1.5)!;
    expect(c.support).toBe(1);
    expect(c.landY).toBeCloseTo(4, 0);
  });
});
