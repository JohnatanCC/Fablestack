import { describe, it, expect } from 'vitest';
import { DEFAULTS } from '../src/config';
import { EMPTY_INPUT, type Controller } from '../src/controllers';
import { Match, type MatchConfig } from '../src/match';
import type { MatchResult } from '../src/modes/types';
import { cardLine, endText, formatClock, hearts } from '../src/survivalHud';

const idle: Controller = { poll: () => EMPTY_INPUT };
const mk = (mode: MatchConfig['mode'] = 'survival') =>
  new Match({ ...DEFAULTS }, { mode, aiCount: 2, difficulty: 'normal' }, idle, () => idle);

describe('formatClock', () => {
  it('formata m:ss arredondando para cima', () => {
    expect(formatClock(150)).toBe('2:30');
    expect(formatClock(9.2)).toBe('0:10');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-3)).toBe('0:00');
    expect(formatClock(60)).toBe('1:00');
    expect(formatClock(59.01)).toBe('1:00');
  });
});

describe('hearts', () => {
  it('cheios e vazios', () => {
    expect(hearts(3)).toBe('♥♥♥');
    expect(hearts(2)).toBe('♥♥♡');
    expect(hearts(0)).toBe('♡♡♡');
  });
});

describe('cardLine', () => {
  it('peças de pé e na pilha', () => {
    expect(cardLine(23, 41)).toBe('23 de pé · 41 na pilha');
  });
});

describe('endText', () => {
  const r = (winner: number | null, reason: MatchResult['reason'], detail?: string): MatchResult =>
    ({ winner, reason, ...(detail ? { detail } : {}) });

  it('humano termina a pilha', () => {
    expect(endText(r(0, 'pile'), mk())).toEqual({ title: 'Vitória!', sub: 'Você terminou a pilha' });
  });
  it('humano é o último de pé', () => {
    expect(endText(r(0, 'lastStanding'), mk())).toEqual({ title: 'Vitória!', sub: 'Último de pé' });
  });
  it('humano vence por peças de pé', () => {
    expect(endText(r(0, 'time', '31 × 27'), mk())).toEqual({ title: 'Vitória!', sub: 'Mais peças de pé: 31 × 27' });
  });
  it('humano perde as 3 vidas', () => {
    const m = mk();
    m.survival!.states[0].eliminated = true;
    expect(endText(r(null, 'eliminated'), m)).toEqual({ title: 'Derrota', sub: 'Você perdeu as 3 vidas' });
    expect(endText(r(1, 'eliminated'), m)).toEqual({ title: 'Derrota', sub: 'Você perdeu as 3 vidas' });
  });
  it('uma IA vence: cita o animal', () => {
    const m = mk();
    expect(endText(r(1, 'pile'), m)).toEqual({ title: 'Derrota', sub: 'a raposa terminou a pilha' });
    expect(endText(r(2, 'lastStanding'), m)).toEqual({ title: 'Derrota', sub: 'o coelho foi o último de pé' });
    expect(endText(r(1, 'time', '40 × 31'), m).sub).toBe('a raposa tinha mais peças de pé: 40 × 31');
  });
  it('empate', () => {
    const m = mk();
    expect(endText(r(null, 'time', '30 × 30'), m).title).toBe('Empate!');
    expect(endText(r(null, 'pile'), m).title).toBe('Empate!');
    expect(endText(r(null, 'time'), m).sub).not.toBe('');
  });
  it('Corrida mantém os textos atuais', () => {
    const m = mk('race');
    expect(endText(r(0, 'gem'), m)).toEqual({ title: 'Vitória!', sub: 'Você canalizou a Gema' });
    expect(endText(r(1, 'gem'), m)).toEqual({ title: 'Derrota — a raposa canalizou a Gema', sub: '' });
  });
});

describe('endText: desempate por peças de pé', () => {
  it('todos eliminados no mesmo passo e o humano com mais peças: "Mais peças de pé"', () => {
    const m = mk();
    expect(endText({ winner: 0, reason: 'eliminated' }, m)).toEqual({ title: 'Vitória!', sub: 'Mais peças de pé' });
  });
});
