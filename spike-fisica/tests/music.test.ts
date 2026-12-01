import { describe, expect, it } from 'vitest';
import { nearGem, survivalIntense } from '../src/music';

describe('nearGem (troca para a música frenética)', () => {
  it('liga quando alguém chega a 6 blocos da Gema', () => {
    expect(nearGem([10, 23], false, 30, false)).toBe(false);
    expect(nearGem([10, 24], false, 30, false)).toBe(true);
  });

  it('só desliga quando todos caem 9 blocos abaixo da Gema (histerese)', () => {
    expect(nearGem([22], false, 30, true)).toBe(true);
    expect(nearGem([20], false, 30, true)).toBe(false);
  });

  it('canalizando a Gema sempre é frenética', () => {
    expect(nearGem([0], true, 30, false)).toBe(true);
  });
});

describe('survivalIntense (música da Sobrevivência)', () => {
  it('frenética nos últimos 30 s ou com 1 vida', () => {
    expect(survivalIntense(31, 3)).toBe(false);
    expect(survivalIntense(30, 3)).toBe(true);
    expect(survivalIntense(100, 1)).toBe(true);
    expect(survivalIntense(100, 2)).toBe(false);
  });
});
