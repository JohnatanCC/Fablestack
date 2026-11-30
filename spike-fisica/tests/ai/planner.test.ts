import { describe, it, expect } from 'vitest';
import { Board, type Input, type PieceData } from '../../src/board';
import { DEFAULTS } from '../../src/config';
import { PIECES } from '../../src/pieces';
import { Planner } from '../../src/ai/planner';

const NONE: Input = {
  moveLeft: false, moveRight: false, rotateCW: false, rotateCCW: false,
  softDrop: false, pushLeft: false, pushRight: false, cast: false,
};
const def = (n: string) => PIECES.find((p) => p.name === n)!;
const NO_GEM = 1000;

function crateTower(): Board {
  const b = new Board({ ...DEFAULTS });
  b.spawnPaused = true;
  for (let i = 0; i < 3; i++) {
    const body = b.createPieceBody(def('O'), 0, 1 + 2 * i);
    body.setUserData({ kind: 'piece', def: def('O'), state: 'placed' } satisfies PieceData);
    b.addPlaced(body);
  }
  for (let i = 0; i < 60; i++) b.step(1 / 60, NONE);
  return b;
}

describe('Planner', () => {
  it('finishes and ranks', () => {
    const b = crateTower();
    const p = new Planner();
    p.start(b, def('O'), { enchant: null, soap: false }, 8, NO_GEM);
    expect(p.starts).toBe(1);
    expect(p.done).toBe(false);
    expect(p.work(1000)).toBe(true);
    expect(p.done).toBe(true);
    const r = p.ranked();
    expect(r.length).toBeGreaterThan(0);
    expect(r.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < r.length; i++) expect(r[i - 1].s).toBeGreaterThanOrEqual(r[i].s);
  });

  // mede tempo de relógio: pode oscilar com a máquina carregada, por isso tenta de novo (o orçamento não muda)
  it('respects the budget', { retry: 2 }, () => {
    const b = crateTower();
    const p = new Planner();
    p.start(b, def('O'), { enchant: null, soap: false }, 16, NO_GEM);
    const durations: number[] = [];
    let calls = 0;
    while (!p.done && calls < 100) {
      const t0 = performance.now();
      p.work(2);
      durations.push(performance.now() - t0);
      calls++;
    }
    expect(p.done).toBe(true);
    expect(calls).toBeGreaterThanOrEqual(2);
    const slowest = p.maxSimMs;
    console.log(`budget: ${calls} calls, longest call ${Math.max(...durations).toFixed(2)} ms, slowest sim ${slowest.toFixed(2)} ms`);
    expect(slowest).toBeGreaterThan(0);
    for (const d of durations) expect(d).toBeLessThan(2 + slowest + 5);
  });

  it('every candidate of a plan sees the tower as it was at start()', () => {
    const plan = (mutate: boolean) => {
      const b = crateTower();
      const p = new Planner();
      p.start(b, def('O'), { enchant: null, soap: false }, 6, NO_GEM);
      let calls = 0;
      while (!p.done) {
        p.work(0.5); // fatias pequenas: cada simulação atravessa várias chamadas
        calls++;
        if (mutate) {
          b.stressTower(1); // a torre real muda entre as fatias
          for (let i = 0; i < 5; i++) b.step(1 / 60, NONE);
        }
      }
      expect(calls).toBeGreaterThan(6);
      return p.ranked().map((q) => ({ x: q.c.x, rot: q.c.rot, s: q.s, gain: q.r.heightGain, top: q.r.top }));
    };
    expect(plan(true)).toEqual(plan(false));
  });
});

describe('Planner step budget', () => {
  it('work({ steps }) never runs more physics steps than granted and is reproducible', () => {
    const run = () => {
      const b = crateTower();
      const p = new Planner();
      p.start(b, def('L'), { enchant: null, soap: false }, 8, NO_GEM);
      const perCall: number[] = [];
      while (!p.done && perCall.length < 1000) {
        const s0 = p.steps;
        p.work({ steps: 25 });
        perCall.push(p.steps - s0);
      }
      expect(p.done).toBe(true);
      for (const n of perCall) {
        expect(n).toBeGreaterThan(0);
        expect(n).toBeLessThanOrEqual(25);
      }
      return { calls: perCall.length, ranked: p.ranked().map((q) => [q.c.x, q.c.rot, q.s]) };
    };
    const a = run();
    const b = run();
    expect(a.calls).toBeGreaterThan(8);
    expect(b).toEqual(a);
  });
});
