import { describe, it, expect } from 'vitest';
import { DEFAULTS } from '../src/config';
import { DropAI, EMPTY_INPUT, type Controller } from '../src/controllers';
import { Match, type MatchConfig } from '../src/match';
import { rulesFor } from '../src/modes';

const DT = 1 / 60;
const idle: Controller = { poll: () => EMPTY_INPUT };
const mk = (cfg: MatchConfig, over: Partial<typeof DEFAULTS> = {}) =>
  new Match({ ...DEFAULTS, ...over }, cfg, idle, () => new DropAI());
const run = (m: Match, n: number) => { for (let i = 0; i < n; i++) m.step(DT); };

describe('regras por modo', () => {
  it('rulesFor devolve o modo pedido', () => {
    expect(rulesFor('race').id).toBe('race');
    expect(rulesFor('training').id).toBe('training');
    expect(rulesFor('race').theme).toBe('sky');
  });

  it('rulesFor devolve instância nova a cada chamada', () => {
    expect(rulesFor('race')).not.toBe(rulesFor('race'));
  });

  it('treino tem 1 jogador e mira a própria torre', () => {
    const m = mk({ mode: 'training', aiCount: 3, difficulty: 'normal' });
    expect(m.players.length).toBe(1);
    expect(m.curseTarget(m.players[0])).toBe(m.players[0]);
    expect(m.theme).toBe('sky');
  });

  it('corrida encerra com result gem e evento ended', () => {
    const m = mk({ mode: 'race', aiCount: 1, difficulty: 'normal' }, { gemHeight: 6 });
    m.players[1].board.stressTower(4);
    run(m, 240);
    for (let i = 0; i < 600 && m.state !== 'ended'; i++) m.step(DT);
    expect(m.state).toBe('ended');
    expect(m.result).toEqual({ winner: 1, reason: 'gem' });
    expect(m.winner!.index).toBe(1);
    expect(m.events).toContainEqual({ type: 'victory', winner: 1 });
    expect(m.events).toContainEqual({ type: 'ended', result: { winner: 1, reason: 'gem' } });
  });

  it('restart recria as regras e limpa o resultado', () => {
    const m = mk({ mode: 'race', aiCount: 1, difficulty: 'normal' });
    const before = m.rules;
    m.end({ winner: null, reason: 'time' });
    expect(m.winner).toBeNull();
    expect(m.result).toEqual({ winner: null, reason: 'time' });
    m.restart();
    expect(m.rules).not.toBe(before);
    expect(m.result).toBeNull();
    expect(m.state).toBe('playing');
  });
});
