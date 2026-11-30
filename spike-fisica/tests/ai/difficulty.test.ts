import { describe, it, expect } from 'vitest';
import { Board } from '../../src/board';
import { DEFAULTS } from '../../src/config';
import type { MatchView } from '../../src/controllers';
import { AIController } from '../../src/ai/aiController';
import { DIFFICULTY, pickIndex } from '../../src/ai/difficulty';

const DT = 1 / 60;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** lista fixa de 5 planos já ordenados (do melhor para o pior) */
const RANKED = ['a', 'b', 'c', 'd', 'e'];

function picks(weights: number[], seed: number, n = 20): number[] {
  const rng = mulberry32(seed);
  return Array.from({ length: n }, () => pickIndex(weights, RANKED.length, rng()));
}

describe('difficulty', () => {
  it('hard always picks the best', () => {
    expect(picks(DIFFICULTY.hard.pickWeights, 1)).toEqual(new Array(20).fill(0));
  });

  it('easy sometimes picks 2nd/3rd', () => {
    const idx = picks(DIFFICULTY.easy.pickWeights, 1);
    expect(idx.some((i) => i > 0)).toBe(true);
    expect(idx.every((i) => i < DIFFICULTY.easy.pickWeights.length)).toBe(true);
  });

  it('pickIndex never goes past the plans that exist', () => {
    for (let r = 0; r < 1; r += 0.05) expect(pickIndex(DIFFICULTY.easy.pickWeights, 1, r)).toBe(0);
  });

  it('easy never soft-drops', () => {
    expect(DIFFICULTY.easy.softDrop).toBe(false);
    const b = new Board({ ...DEFAULTS, gemHeight: 60 });
    const ai = new AIController('easy', mulberry32(2));
    const ctx: MatchView = { opponents: [], gemHeight: 60, timeToSwap: 30 };
    let planned = false;
    for (let f = 0; f < 900; f++) {
      const out = ai.poll(DT, b, ctx);
      expect(out.softDrop).toBe(false);
      if (ai.plan) planned = true;
      b.step(DT, out);
    }
    expect(planned).toBe(true);
  }, 30_000);

  it('hard AI follows the top-ranked plan', () => {
    const b = new Board({ ...DEFAULTS, gemHeight: 60 });
    const ai = new AIController('hard', mulberry32(3));
    const ctx: MatchView = { opponents: [], gemHeight: 60, timeToSwap: 30 };
    let f = 0;
    while (!(ai.plan && ai.planner.done) && f++ < 600) b.step(DT, ai.poll(DT, b, ctx));
    expect(ai.plan).not.toBeNull();
    expect(ai.plan!.c).toBe(ai.planner.ranked()[0].c);
  }, 30_000);
});
