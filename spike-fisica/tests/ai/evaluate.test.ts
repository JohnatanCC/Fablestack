import { describe, it, expect } from 'vitest';
import { Board, type Input, type PieceData } from '../../src/board';
import { DEFAULTS } from '../../src/config';
import { PIECES } from '../../src/pieces';
import { listCandidates, type Candidate } from '../../src/ai/candidates';
import { simulate, score, Simulation } from '../../src/ai/evaluate';

const NONE: Input = {
  moveLeft: false, moveRight: false, rotateCW: false, rotateCCW: false,
  softDrop: false, pushLeft: false, pushRight: false, cast: false,
};
const def = (n: string) => PIECES.find((p) => p.name === n)!;
const run = (b: Board, n: number) => { for (let i = 0; i < n; i++) b.step(1 / 60, NONE); };
const NO_GEM = 1000;

function emptyBoard() {
  const b = new Board({ ...DEFAULTS });
  b.spawnPaused = true;
  return b;
}

/** coloca uma peça já assentada (como se tivesse sido solta ali) */
function put(b: Board, name: string, x: number, y: number) {
  const body = b.createPieceBody(def(name), x, y);
  body.setUserData({ kind: 'piece', def: def(name), state: 'placed' } satisfies PieceData);
  b.addPlaced(body);
}

function cand(b: Board, name: string, rot: number, x: number): Candidate {
  const c = listCandidates(b, def(name)).find((q) => q.rot === rot && Math.abs(q.x - x) < 1e-6);
  expect(c).toBeDefined();
  return c!;
}

describe('simulate + score', () => {
  it('dropping into the sea always loses', () => {
    const b = emptyBoard();
    const o = def('O');
    const all = listCandidates(b, o);
    const best = Math.max(...all.filter((c) => c.support > 0)
      .map((c) => score(simulate(b, o, c), NO_GEM)));
    const sea = cand(b, 'O', 0, b.p.islandWidth / 2 + 3);
    const r = simulate(b, o, sea);
    expect(r.landed).toBe(false);
    expect(best).toBeGreaterThan(score(r, NO_GEM));
  });

  it('covering a hole is penalized', () => {
    const b = emptyBoard();
    put(b, 'O', -1.5, 1);
    put(b, 'O', 1.5, 1);
    run(b, 60);
    const i = def('I');
    // I is vertical at rot 0 in this game; rot 1 is the horizontal one
    const across = cand(b, 'I', 1, 0);
    const rAcross = simulate(b, i, across);
    expect(rAcross.landed).toBe(true);
    expect(rAcross.holes).toBeGreaterThan(0);
    // x = 0 is off the vertical I's half-block grid, so build the candidate by hand (gap floor = 0)
    const inGap: Candidate = { x: 0, rot: 0, landY: 2, support: 1, probe: 0 };
    const rIn = simulate(b, i, inGap);
    expect(rIn.landed).toBe(true);
    expect(rIn.holes).toBe(0);
    expect(score(rIn, NO_GEM)).toBeGreaterThan(score(rAcross, NO_GEM));
  });

  it('flat beats tipping', () => {
    const b = emptyBoard();
    put(b, 'O', 0, 1);
    run(b, 60);
    const o = def('O');
    const flat = score(simulate(b, o, cand(b, 'O', 0, 0)), NO_GEM);
    const tip = score(simulate(b, o, cand(b, 'O', 0, 1.5)), NO_GEM);
    expect(flat).toBeGreaterThan(tip);
  });

  it('simulate does not change the real board', () => {
    const b = emptyBoard();
    b.stressTower(4);
    run(b, 120);
    const before = [...b.placed].map((p) => ({ ...p.getPosition(), a: p.getAngle() }));
    const size = b.placed.size;
    const lost = b.lost;
    const top = b.towerTop;
    const cands = listCandidates(b, def('T'));
    for (let k = 0; k < 10; k++) simulate(b, def('T'), cands[(k * 7) % cands.length]);
    expect(b.placed.size).toBe(size);
    expect(b.lost).toBe(lost);
    expect(b.towerTop).toBe(top);
    expect(b.active).toBeNull();
    [...b.placed].forEach((p, k) => {
      expect(p.getPosition().x).toBe(before[k].x);
      expect(p.getPosition().y).toBe(before[k].y);
      expect(p.getAngle()).toBe(before[k].a);
    });
  });

  // mede tempo de relógio: com os outros arquivos de teste rodando em paralelo pode oscilar, por isso tenta de novo (o limite não muda)
  it('cost guard: one simulate on a 10-piece tower < 60 ms', { retry: 2 }, () => {
    const b = emptyBoard();
    b.stressTower(10);
    run(b, 180);
    const c = cand(b, 'O', 0, 0);
    const t0 = performance.now();
    simulate(b, def('O'), c); // primeira chamada (inclui aquecimento do JIT)
    const first = performance.now() - t0;
    const t1 = performance.now();
    simulate(b, def('O'), c);
    const warm = performance.now() - t1;
    console.log(`[cost guard] simulate on 10-piece tower: first ${first.toFixed(1)} ms, warm ${warm.toFixed(1)} ms`);
    expect(warm).toBeLessThan(60);
  });

  it('a simulation split into tiny slices gives the same result as simulate', () => {
    const b = emptyBoard();
    b.stressTower(6);
    run(b, 180);
    const c = cand(b, 'O', 0, 0);
    const whole = simulate(b, def('O'), c);
    const s = new Simulation(b, def('O'), c);
    let slices = 0;
    while (!s.advance(0)) slices++; // prazo já vencido: um passo de física por chamada
    expect(slices).toBeGreaterThan(10);
    expect(s.result()).toEqual(whole);
  });
});
