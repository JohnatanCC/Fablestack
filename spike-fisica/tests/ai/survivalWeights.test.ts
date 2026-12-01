import { describe, it, expect } from 'vitest';
import { DEFAULTS } from '../../src/config';
import type { Controller, MatchView } from '../../src/controllers';
import { EMPTY_INPUT } from '../../src/controllers';
import { Match, type MatchConfig } from '../../src/match';
import { SAFE_WEIGHTS, score, type SimResult } from '../../src/ai/evaluate';

const base: SimResult = {
  landed: true, lost: 0, heightGain: 0, top: 3, tilt: 0, residual: 0, roughness: 0, holes: 0, support: 0,
};

describe('SAFE_WEIGHTS', () => {
  it('prefere um resultado baixo e estável a um mais alto que perdeu uma peça', () => {
    const safe = { ...base, heightGain: 1, lost: 0 };
    const tall = { ...base, heightGain: 4, lost: 1 };
    expect(score(safe, Infinity, SAFE_WEIGHTS)).toBeGreaterThan(score(tall, Infinity, SAFE_WEIGHTS));
  });

  it("sem perdas, prefere o resultado mais baixo (height negativo)", () => {
    const low = { ...base, heightGain: 1, lost: 0 };
    const high = { ...base, heightGain: 4, lost: 0 };
    expect(score(low, Infinity, SAFE_WEIGHTS)).toBeGreaterThan(score(high, Infinity, SAFE_WEIGHTS));
  });
});

describe('Match -> MatchView.weights', () => {
  const spy = () => {
    const seen: MatchView[] = [];
    const c: Controller = { poll: (_dt, _b, ctx) => { seen.push(ctx); return EMPTY_INPUT; } };
    return { seen, c };
  };
  const play = (cfg: MatchConfig) => {
    const { seen, c } = spy();
    const m = new Match({ ...DEFAULTS }, cfg, c, () => c);
    m.step(1 / 60);
    return seen;
  };

  it('na Sobrevivência o ctx traz SAFE_WEIGHTS e gemHeight infinito', () => {
    const seen = play({ mode: 'survival', aiCount: 1, difficulty: 'normal' });
    expect(seen.length).toBeGreaterThan(0);
    for (const ctx of seen) {
      expect(ctx.weights).toBe(SAFE_WEIGHTS);
      expect(ctx.gemHeight).toBe(Infinity);
    }
  });

  it('na Corrida weights é undefined', () => {
    for (const ctx of play({ mode: 'race', aiCount: 1, difficulty: 'normal' })) expect(ctx.weights).toBeUndefined();
  });
});
